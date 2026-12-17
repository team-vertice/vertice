// A vertice:// link on a fresh install: add/select the external server and
// join the room after the guest session is accepted.
import { spawn } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { createConnection } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const port = process.env.PORT || "8143";
const userData = "/tmp/vertice-deeplink-data";
const serverData = "/tmp/vertice-deeplink-server";
rmSync(userData, { recursive: true, force: true });
rmSync(serverData, { recursive: true, force: true });

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.VERTICE_SERVER;

const server = spawn(process.execPath, [join(projectRoot, "server", "server.js")], {
  cwd: projectRoot,
  env: { ...env, PORT: port, VERTICE_CHAT_DADOS: serverData },
  detached: true,
  stdio: ["ignore", "pipe", "pipe"],
});
server.stdout.on("data", () => {});
server.stderr.on("data", () => {});

const portOpen = (value) =>
  new Promise((resolve) => {
    const socket = createConnection({ host: "127.0.0.1", port: Number(value) });
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => (socket.destroy(), resolve(false)));
  });
const deadline = Date.now() + 15000;
while (!(await portOpen(port))) {
  if (Date.now() > deadline) {
    console.error("Failed: the server did not start.");
    process.exit(1);
  }
  await new Promise((resolve) => setTimeout(resolve, 200));
}

const link =
  `vertice://join?server=${encodeURIComponent(`http://localhost:${port}`)}` +
  "&sala=PATIO";
const app = spawn(
  process.execPath,
  [
    join(projectRoot, "scripts", "launch.mjs"),
    "--no-dev",
    `--user-data-dir=${userData}`,
    link,
  ],
  {
    cwd: projectRoot,
    env: {
      ...env,
      VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", "drive-deeplink.js"),
      VERTICE_TEST_NO_SANDBOX: "1",
    },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  },
);

let output = "";
app.stdout.on("data", (chunk) => {
  output += chunk.toString();
  process.stdout.write(chunk);
});
app.stderr.on("data", (chunk) => (output += chunk.toString()));

function kill(process) {
  try {
    process.kill(-process.pid, "SIGKILL");
  } catch {
    process.kill("SIGKILL");
  }
}

const timeout = setTimeout(() => {
  console.error("Failed: the app did not respond in time.");
  kill(app);
  kill(server);
  process.exit(1);
}, 180000);

app.on("exit", () => {
  clearTimeout(timeout);
  kill(server);
  const line = output.split("\n").find((item) => item.includes("RESULT "));
  const result = line ? JSON.parse(line.split("RESULT ")[1]) : null;
  let saved = null;
  try {
    saved = JSON.parse(readFileSync(join(userData, "config.json"), "utf8"));
  } catch {
    /* no config */
  }
  const entry = saved?.servers?.find(
    (item) => item.url === `http://localhost:${port}`,
  );
  console.log("\n" + JSON.stringify({ result, saved }, null, 2));

  const checks = [
    ["the server was added to the rail", Boolean(entry)],
    ["the server was selected", saved?.selected === `http://localhost:${port}`],
    ["the external page opened", result?.origin === `http://localhost:${port}`],
    ["the guest session was accepted", result?.authenticated === true],
    ["the link entered the room after login", result?.room === "PATIO"],
    ["signaling connected", result?.socketOpen === true],
  ];
  let failures = 0;
  for (const [name, ok] of checks) {
    console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
    if (!ok) failures += 1;
  }
  console.log(`\n${checks.length - failures}/${checks.length} checks passed.`);
  process.exit(failures ? 1 : 0);
});
