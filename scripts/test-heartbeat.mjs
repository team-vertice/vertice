// Connection beat: without it, a stopped room loses the WebSocket to the proxy timeout and the
// participant appears to "leave and return alone".
import { spawn } from "node:child_process";
import { createConnection } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket } from "ws";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const porta = process.env.PORT || "8260";
const interval = 800; // quick beats so the test doesn't take long

const server = spawn(
  process.execPath,
  [join(projectRoot, "server", "server.js")],
  {
    cwd: projectRoot,
    env: { ...process.env, PORT: porta, VERTICE_PING_MS: String(interval) },
    detached: true,
    stdio: "ignore",
  },
);

const portaAberta = () =>
  new Promise((resolve) => {
    const s = createConnection({ host: "127.0.0.1", port: Number(porta) });
    s.once("connect", () => (s.destroy(), resolve(true)));
    s.once("error", () => (s.destroy(), resolve(false)));
  });
const prazo = Date.now() + 15000;
while (!(await portaAberta())) {
  if (Date.now() > prazo) {
    console.error("Failed: the server did not start.");
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 200));
}

const waitTime = (ms) => new Promise((r) => setTimeout(r, ms));

function client(responde) {
  const socket = new WebSocket(`ws://localhost:${porta}`);
  const state = { pings: 0, fechado: false, aberto: false };
  socket.on("open", () => {
    state.aberto = true;
    // Handshake: without it, the server refuses the connection.
    socket.send(JSON.stringify({ type: "cliente", protocolo: 1, versao: "teste" }));
  });
  socket.on("close", () => (state.fechado = true));
  socket.on("message", (raw) => {
    const message = JSON.parse(raw.toString());
    if (message.type !== "ping") return;
    state.pings += 1;
    if (responde) socket.send(JSON.stringify({ type: "pong" }));
  });
  return { socket, estado: state };
}

const vivo = client(true);
// "Old" client: ignores application ping, like previous versions. It only responds to the
// protocol pong, which the browser does on its own — and therefore this needs to stay
// connected.
const antigo = client(false);
await waitTime(300);

// Time equivalent to ~6 beats: the mute must be overturned, the live must not.
await waitTime(interval * 6);

const checagens = [
  ["the server sends a heartbeat", vivo.estado.pings >= 3],
  ["quem responde continua conectado", vivo.estado.fechado === false],
  ["the old client is not dropped by the heartbeat", antigo.estado.fechado === false],
  ["the old client also receives heartbeats", antigo.estado.pings >= 3],
];
let falhas = 0;
for (const [name, ok] of checagens) {
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
  if (!ok) falhas += 1;
}
console.log(
  `\nheartbeats received: ${vivo.estado.pings} | old client dropped: ${antigo.estado.fechado}`,
);
console.log(`${checagens.length - falhas}/${checagens.length} checks passed.`);
vivo.socket.close();
antigo.socket.close();
try {
  process.kill(-server.pid, "SIGKILL");
} catch {
  server.kill("SIGKILL");
}
process.exit(falhas ? 1 : 0);
