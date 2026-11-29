// Connection beat: without it, a stopped room loses the WebSocket to the proxy timeout and the
// participant appears to "leave and return alone".
import { spawn } from "node:child_process";
import { createConnection } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket } from "ws";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const port = process.env.PORT || "8260";
const interval = 800; // quick beats so the test doesn't take long

const server = spawn(
  process.execPath,
  [join(projectRoot, "server", "server.js")],
  {
    cwd: projectRoot,
    env: { ...process.env, PORT: port, VERTICE_PING_MS: String(interval) },
    detached: true,
    stdio: "ignore",
  },
);

const portOpen = () =>
  new Promise((resolve) => {
    const s = createConnection({ host: "127.0.0.1", port: Number(port) });
    s.once("connect", () => (s.destroy(), resolve(true)));
    s.once("error", () => (s.destroy(), resolve(false)));
  });
const deadline = Date.now() + 15000;
while (!(await portOpen())) {
  if (Date.now() > deadline) {
    console.error("Failed: the server did not start.");
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 200));
}

const waitTime = (ms) => new Promise((r) => setTimeout(r, ms));

function client(responde) {
  const socket = new WebSocket(`ws://localhost:${port}`);
  const state = { pings: 0, closed: false, open: false };
  socket.on("open", () => {
    state.open = true;
    // Handshake: without it, the server refuses the connection.
    socket.send(JSON.stringify({ type: "client", protocol: 2, version: "2.10.0" }));
  });
  socket.on("close", () => (state.closed = true));
  socket.on("message", (raw) => {
    const message = JSON.parse(raw.toString());
    if (message.type !== "ping") return;
    state.pings += 1;
    if (responde) socket.send(JSON.stringify({ type: "pong" }));
  });
  return { socket, state };
}

const alive = client(true);
// "Old" client: ignores application ping, like previous versions. It only responds to the
// protocol pong, which the browser does on its own — and therefore this needs to stay
// connected.
const previous = client(false);
await waitTime(300);

// Time equivalent to ~6 beats: the mute must be overturned, the live must not.
await waitTime(interval * 6);

const checks = [
  ["the server sends a heartbeat", alive.state.pings >= 3],
  ["whoever answers stays connected", alive.state.closed === false],
  ["the old client is not dropped by the heartbeat", previous.state.closed === false],
  ["the old client also receives heartbeats", previous.state.pings >= 3],
];
let failures = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
  if (!ok) failures += 1;
}
console.log(
  `\nheartbeats received: ${alive.state.pings} | old client dropped: ${previous.state.closed}`,
);
console.log(`${checks.length - failures}/${checks.length} checks passed.`);
alive.socket.close();
previous.socket.close();
try {
  process.kill(-server.pid, "SIGKILL");
} catch {
  server.kill("SIGKILL");
}
process.exit(failures ? 1 : 0);
