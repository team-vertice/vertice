// Separate client and server: the server runs alone (like hosting) and the desktop app just
// connects to it, without uploading any server.
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createConnection } from "node:net";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const port = process.env.PORT || "8130";

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const server = spawn(process.execPath, [join(projectRoot, "server", "server.js")], {
  cwd: projectRoot,
  env: { ...env, PORT: port },
  detached: true,
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
server.stdout.on("data", (chunk) => (serverLog += chunk.toString()));

const portOpen = (port) =>
  new Promise((resolve) => {
    const socket = createConnection({ host: "127.0.0.1", port: Number(port) });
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

// The app's default port is purposely occupied: if it ignored the configuration and upload
// your own server, the conflict would appear here.
const app = spawn(
  process.execPath,
  [
    join(projectRoot, "scripts", "launch.mjs"),
    "--no-dev",
    // Own userData: without this, the test would inherit the server configured on the machine.
    "--user-data-dir=/tmp/vertice-test-hosted",
  ],
  {
    cwd: projectRoot,
    env: {
      ...env,
      VERTICE_SERVER: `http://localhost:${port}`,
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

function kill(processo) {
  try {
    process.kill(-processo.pid, "SIGKILL");
  } catch {
    processo.kill("SIGKILL");
  }
}

const limite = setTimeout(() => {
  console.error("Failed: the app did not respond in time.");
  kill(app);
  kill(server);
  process.exit(1);
}, 120000);

app.on("exit", async () => {
  clearTimeout(limite);
  const line = output.split("\n").find((item) => item.includes("RESULT "));
  const r = line ? JSON.parse(line.split("RESULT ")[1]) : null;
  const aindaNoAr = await portOpen(port);
  kill(server);
  console.log("\n" + JSON.stringify(r, null, 2));

  const checks = [
    ["the app uses the configured server", output.includes(`[vertice] server at http://localhost:${port}`)],
    ["the shell has its own local server", /\[vertice\] shell at http:\/\/localhost:\d+/.test(output)],
    ["the page came from the external server", r?.origin === `http://localhost:${port}`],
    ["authenticated through the external server", r?.authenticated === true],
    ["joined the room", r?.room === "PATIO"],
    ["signaling connected", r?.socketOpen === true],
    ["capture bridge allowed for this origin", r?.bridgeWorks === true],
    ["the external server stayed up", aindaNoAr],
  ];
  let failures = 0;
  for (const [name, ok] of checks) {
    console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
    if (!ok) failures += 1;
  }
  console.log(
    `\n${checks.length - failures}/${checks.length} checks passed.`,
  );
  process.exit(failures ? 1 : 0);
});
