// Migration from the old single-server desktop: the server that was in
// `config.json` becomes the first rail item and stays selected. The shell
// opens immediately; there is no blocking first-run screen anymore.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createConnection } from "node:net";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const port = process.env.PORT || "8195";
const url = `http://localhost:${port}`;
const userDataDir = "/tmp/vertice-setup-test";
rmSync(userDataDir, { recursive: true, force: true });
mkdirSync(userDataDir, { recursive: true });
// The shape written by every install before the server rail.
writeFileSync(
  join(userDataDir, "config.json"),
  `${JSON.stringify({ server: url }, null, 2)}\n`,
);

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.VERTICE_SERVER;

const server = spawn(process.execPath, [join(projectRoot, "server", "server.js")], {
  cwd: projectRoot,
  env: { ...env, PORT: port },
  detached: true,
  stdio: "ignore",
});

const portOpen = () =>
  new Promise((resolve) => {
    const socket = createConnection({ host: "127.0.0.1", port: Number(port) });
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => (socket.destroy(), resolve(false)));
  });

const deadline = Date.now() + 15000;
while (!(await portOpen())) {
  if (Date.now() > deadline) {
    console.error("Failed: the server did not start.");
    process.exit(1);
  }
  await new Promise((resolve) => setTimeout(resolve, 200));
}

const app = spawn(
  process.execPath,
  [
    join(projectRoot, "scripts", "launch.mjs"),
    "--no-dev",
    `--user-data-dir=${userDataDir}`,
  ],
  {
    cwd: projectRoot,
    env: {
      ...env,
      VERTICE_TEST_EMPTY_SCREENS: "1",
      VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", "drive-hosted.js"),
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

  const resultLine = output.split("\n").find((line) => line.includes("RESULT "));
  const result = resultLine
    ? JSON.parse(resultLine.split("RESULT ")[1])
    : null;
  const configFile = join(userDataDir, "config.json");
  const savedConfig = JSON.parse(readFileSync(configFile, "utf8"));
  const migrated = savedConfig.servers?.find((item) => item.url === url);

  console.log("\n" + JSON.stringify({ result, savedConfig }, null, 2));

  const checks = [
    ["the old server is in the rail list", Boolean(migrated)],
    ["the old server is selected", savedConfig.selected === url],
    ["the legacy server field follows the selection", savedConfig.server === url],
    ["no blocking first-run screen appeared", !output.includes("SETUP ")],
    ["the old server was announced", output.includes(`[vertice] server at ${url}`)],
    ["the app connected to the migrated server", result?.origin === url],
    ["joined the room through the migrated server", result?.room === "PATIO"],
    ["authenticated through the migrated server", result?.authenticated === true],
    ["the capture bridge kept working", result?.bridgeWorks === true],
  ];
  let failures = 0;
  for (const [name, ok] of checks) {
    console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
    if (!ok) failures += 1;
  }
  console.log(`\n${checks.length - failures}/${checks.length} checks passed.`);
  rmSync(userDataDir, { recursive: true, force: true });
  process.exit(failures ? 1 : 0);
});
