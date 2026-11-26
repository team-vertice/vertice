// "Who's talking" flag, with two real clients: one emits the tone in bursts and the other
// checks if the edge lights up and goes out together.
//
// Detection is local, made from received audio — so it needs to be measured on the side of
// those who watch, and not those who speak.
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const port = process.env.PORT || "8300";
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const client = (name, extra, roteiro) => {
  rmSync(`/tmp/vertice-fala-${name}`, { recursive: true, force: true });
  return spawn(
    process.execPath,
    [
      join(projectRoot, "scripts", "launch.mjs"),
      "--no-dev",
      `--user-data-dir=/tmp/vertice-fala-${name}`,
    ],
    {
      cwd: projectRoot,
      env: {
        ...env,
        ...extra,
        VERTICE_TEST_KEEPALIVE: "1",
        VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", roteiro),
      },
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
};

const observer = client("obs", { PORT: port }, "drive-observe-speech.js");
let observerOutput = "";
observer.stdout.on("data", (c) => (observerOutput += c));
observer.stderr.on("data", (c) => (observerOutput += c));

await new Promise((r) => setTimeout(r, 9000));
const speaker = client(
  "fala",
  { VERTICE_SERVER: `http://localhost:${port}` },
  "drive-speech-bursts.js",
);
let speechOutput = "";
speaker.stdout.on("data", (c) => (speechOutput += c));
speaker.stderr.on("data", (c) => (speechOutput += c));

const findResult = (text) =>
  text.split("\n").find((line) => line.includes("RESULTADO "));
const deadline = Date.now() + 200000;
while (Date.now() < deadline && !findResult(observerOutput))
  await new Promise((r) => setTimeout(r, 400));

const kill = (p) => {
  try {
    process.kill(-p.pid, "SIGKILL");
  } catch {
    p.kill("SIGKILL");
  }
};
kill(observer);
kill(speaker);

const r = findResult(observerOutput)
  ? JSON.parse(findResult(observerOutput).split("RESULTADO ")[1])
  : null;
console.log("\n" + JSON.stringify(r, null, 2));

if (!r || r.error) {
  console.error(`\nFailed: ${r?.error ?? "the observer did not report anything"}`);
  console.error("\n--- speaker output ---\n" + speechOutput.slice(-2000));
  process.exit(1);
}

const checks = [
  ["in silence nobody appears speaking", r.silentNobodyMarked === true],
  ["the border lights up when the other speaks", r.acendeuQuandoFalou === true],
  ["and does not flicker between syllables", r.ficouEstavelDuranteAFala === true],
  ["turns off when they stop", r.clearedInSilence === true],
  ["and lights up again on the next speech", r.litAgain === true],
  ["a muted person never appears speaking", r.iWasNeverMarked === true],
];

let failures = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
  if (!ok) failures += 1;
}
console.log(`\n${checks.length - failures}/${checks.length} checks passed.`);
process.exit(failures ? 1 : 0);
