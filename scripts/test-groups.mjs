// Four people in two rooms: in each one, someone shares the screen with sound and someone
// talks.
//
// It proves two things that the mesh didn't need to prove: that the SFU delivers to whoever
// must (each person only receives it from their classmate) and that it DOES NOT leak between
// rooms — all pass through the same media server, and a routing error would send the screen
// from one group to the other.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const port =
  process.env.PORT || String(8300 + Math.floor(Math.random() * 500));
const dataDir = mkdtempSync(join(tmpdir(), "vertice-e2e-groups-"));
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

/** Builds each participant's script: share or chat. */
function scriptFor({ name, room, role }) {
  const path = `/tmp/vertice-group-${name}.js`;
  writeFileSync(
    path,
    `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (c, n = 120) => { for (let i = 0; i < n; i++) { if (c()) return true; await wait(250); } return false; };
  try {
    await waitFor(() => ui.existe("name-input"), 80);
    ui.definir("name-input", ${JSON.stringify(name)});
    ui.clicar("guest-button");
    if (!(await waitFor(() => state.authenticated))) return { name: ${JSON.stringify(name)}, error: "did not authenticate" };
    await waitFor(() => ui.elemento("room-${room}"));
    ui.clicar("room-${room}");
    if (!(await waitFor(() => state.room?.code === "${room}"))) return { name: ${JSON.stringify(name)}, error: "did not join the room" };

    ${
      role === "shares"
        ? `ui.clicar("screen-button");
    if (!(await waitFor(() => document.querySelector(".share-source"), 120)))
      return { name: ${JSON.stringify(name)}, error: "picker did not list sources" };
    document.querySelector(".share-source").click();
    await wait(300);
    ui.marcar("with-audio", true);
    ui.clicar("confirm-sharing");
    if (!(await waitFor(() => state.screenSharing, 120)))
      return { name: ${JSON.stringify(name)}, error: "did not start sharing" };`
        : `await acoes.falarTom(660, 0.3);`
    }

    // Time for everyone to meet and the tracks to start flowing.
    await wait(22000);

    const peers = [...state.peers.values()];
    return {
      name: ${JSON.stringify(name)},
      room: state.room?.code ?? null,
      role: ${JSON.stringify(role)},
      sharing: state.screenSharing,
      sending: trilhasEnviadas().map((t) => t.type).sort(),
      peers: peers.map((c) => c.name).sort(),
      receiving: peers.flatMap((c) => (c.trilhas ?? []).map((t) => c.name + ":" + t)).sort(),
      participantsOnScreen: document.querySelectorAll(".participant").length,
      videoPanel: document.querySelectorAll(".remote-media-card").length,
    };
  } catch (error) {
    return { name: ${JSON.stringify(name)}, error: String(error?.message || error) };
  }
})();`,
  );
  return path;
}

const people = [
  { name: "ana", room: "PATIO", role: "shares", host: true },
  { name: "bia", room: "PATIO", role: "talks" },
  { name: "caio", room: "ESTUDIO", role: "shares" },
  { name: "dani", room: "ESTUDIO", role: "talks" },
];

const processes = [];
const outputs = new Map();

function startClient(person) {
  rmSync(`/tmp/vertice-group-${person.name}`, { recursive: true, force: true });
  const child = spawn(
    process.execPath,
    [
      join(projectRoot, "scripts", "launch.mjs"),
      "--no-dev",
      `--user-data-dir=/tmp/vertice-group-${person.name}`,
    ],
    {
      cwd: projectRoot,
      env: {
        ...env,
        ...(person.host
          ? { PORT: port, VERTICE_CHAT_DADOS: dataDir }
          : { VERTICE_SERVER: `http://localhost:${port}` }),
        VERTICE_TEST_KEEPALIVE: "1",
        VERTICE_TEST_SCRIPT: scriptFor(person),
      },
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  outputs.set(person.name, "");
  child.stdout.on("data", (c) => outputs.set(person.name, outputs.get(person.name) + c));
  child.stderr.on("data", (c) => outputs.set(person.name, outputs.get(person.name) + c));
  processes.push(child);
}

// The host goes up first: he is the one who serves the server for the other three.
startClient(people[0]);
await new Promise((r) => setTimeout(r, 10000));
for (const person of people.slice(1)) {
  startClient(person);
  await new Promise((r) => setTimeout(r, 3000));
}

const findResult = (text) => text.split("\n").find((l) => l.includes("RESULT "));
const deadline = Date.now() + 240000;
while (
  Date.now() < deadline &&
  [...outputs.values()].filter((s) => findResult(s)).length < people.length
)
  await new Promise((r) => setTimeout(r, 500));

for (const child of processes) {
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}

const results = {};
for (const person of people) {
  const line = findResult(outputs.get(person.name) ?? "");
  results[person.name] = line
    ? JSON.parse(line.split("RESULT ")[1])
    : { name: person.name, error: "did not report" };
}
console.log("\n" + JSON.stringify(results, null, 2));

const { ana, bia, caio, dani } = results;
const onlyFromPeer = (person, peer) =>
  (person?.receiving ?? []).length > 0 &&
  (person?.receiving ?? []).every((t) => t.startsWith(peer + ":"));

const checks = [
  ["all four joined the right room",
    ana?.room === "PATIO" && bia?.room === "PATIO" &&
    caio?.room === "ESTUDIO" && dani?.room === "ESTUDIO"],
  ["each one sees only their roommate",
    JSON.stringify(ana?.peers) === JSON.stringify(["bia"]) &&
    JSON.stringify(bia?.peers) === JSON.stringify(["ana"]) &&
    JSON.stringify(caio?.peers) === JSON.stringify(["dani"]) &&
    JSON.stringify(dani?.peers) === JSON.stringify(["caio"])],
  ["the sharer sends screen and system audio",
    ana?.sharing === true && caio?.sharing === true &&
    ana?.sending?.includes("screen") && ana?.sending?.includes("screenSound") &&
    caio?.sending?.includes("screen") && caio?.sending?.includes("screenSound")],
  ["whoever talks sends voice",
    bia?.sharing === false && dani?.sharing === false &&
    bia?.sending?.includes("microphone") && dani?.sending?.includes("microphone")],
  ["the talker receives the roommate's screen and sound",
    (bia?.receiving ?? []).includes("ana:screen") &&
    (bia?.receiving ?? []).includes("ana:stream") &&
    (dani?.receiving ?? []).includes("caio:screen") &&
    (dani?.receiving ?? []).includes("caio:stream")],
  ["whoever shares hears whoever talks",
    (ana?.receiving ?? []).includes("bia:voice") &&
    (caio?.receiving ?? []).includes("dani:voice")],
  // The point of the test: all rooms go through the same media server.
  ["nothing leaks from one room to the other",
    onlyFromPeer(ana, "bia") && onlyFromPeer(bia, "ana") &&
    onlyFromPeer(caio, "dani") && onlyFromPeer(dani, "caio")],
  ["the video appears on the viewer's screen",
    bia?.videoPanel === 1 && dani?.videoPanel === 1],
];

let failures = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
  if (!ok) failures += 1;
}
console.log(`\n${checks.length - failures}/${checks.length} checks passed.`);
rmSync(dataDir, { recursive: true, force: true });
process.exit(failures ? 1 : 0);
