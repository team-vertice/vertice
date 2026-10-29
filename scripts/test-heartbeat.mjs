// Connection beat: without it, a stopped room loses the WebSocket to the proxy timeout and the
// participant appears to "leave and return alone".
import { spawn } from "node:child_process";
import { createConnection } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket } from "ws";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const porta = process.env.PORT || "8260";
const intervalo = 800; // quick beats so the test doesn't take long

const servidor = spawn(
  process.execPath,
  [join(projectRoot, "server", "server.js")],
  {
    cwd: projectRoot,
    env: { ...process.env, PORT: porta, VERTICE_PING_MS: String(intervalo) },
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
    console.error("Falhou: servidor não subiu.");
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 200));
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function cliente(responde) {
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

const vivo = cliente(true);
// "Old" client: ignores application ping, like previous versions. It only responds to the
// protocol pong, which the browser does on its own — and therefore this needs to stay
// connected.
const antigo = cliente(false);
await espera(300);

// Time equivalent to ~6 beats: the mute must be overturned, the live must not.
await espera(intervalo * 6);

const checagens = [
  ["o servidor manda batimento", vivo.estado.pings >= 3],
  ["quem responde continua conectado", vivo.estado.fechado === false],
  ["cliente antigo não é derrubado pelo batimento", antigo.estado.fechado === false],
  ["o cliente antigo também recebe as batidas", antigo.estado.pings >= 3],
];
let falhas = 0;
for (const [nome, ok] of checagens) {
  console.log(`${ok ? "  ok  " : " FALHA"} ${nome}`);
  if (!ok) falhas += 1;
}
console.log(
  `\nbatidas recebidas: ${vivo.estado.pings} | cliente antigo caiu: ${antigo.estado.fechado}`,
);
console.log(`${checagens.length - falhas}/${checagens.length} verificações passaram.`);
vivo.socket.close();
antigo.socket.close();
try {
  process.kill(-servidor.pid, "SIGKILL");
} catch {
  servidor.kill("SIGKILL");
}
process.exit(falhas ? 1 : 0);
