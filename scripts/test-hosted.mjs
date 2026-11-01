// Separate client and server: the server runs alone (like hosting) and the desktop app just
// connects to it, without uploading any server.
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createConnection } from "node:net";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const porta = process.env.PORT || "8130";

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const server = spawn(process.execPath, [join(projectRoot, "server", "server.js")], {
  cwd: projectRoot,
  env: { ...env, PORT: porta },
  detached: true,
  stdio: ["ignore", "pipe", "pipe"],
});
let logDoServidor = "";
server.stdout.on("data", (chunk) => (logDoServidor += chunk.toString()));

const portaAberta = (port) =>
  new Promise((resolve) => {
    const socket = createConnection({ host: "127.0.0.1", port: Number(port) });
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => (socket.destroy(), resolve(false)));
  });

const prazo = Date.now() + 15000;
while (!(await portaAberta(porta))) {
  if (Date.now() > prazo) {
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
    "--user-data-dir=/tmp/vertice-teste-hosted",
  ],
  {
    cwd: projectRoot,
    env: {
      ...env,
      VERTICE_SERVER: `http://localhost:${porta}`,
      VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", "drive-hosted.js"),
    },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  },
);

let saida = "";
app.stdout.on("data", (chunk) => {
  saida += chunk.toString();
  process.stdout.write(chunk);
});
app.stderr.on("data", (chunk) => (saida += chunk.toString()));

function matar(processo) {
  try {
    process.kill(-processo.pid, "SIGKILL");
  } catch {
    processo.kill("SIGKILL");
  }
}

const limite = setTimeout(() => {
  console.error("Failed: the app did not respond in time.");
  matar(app);
  matar(server);
  process.exit(1);
}, 120000);

app.on("exit", async () => {
  clearTimeout(limite);
  const linha = saida.split("\n").find((item) => item.includes("RESULTADO "));
  const r = linha ? JSON.parse(linha.split("RESULTADO ")[1]) : null;
  const aindaNoAr = await portaAberta(porta);
  matar(server);
  console.log("\n" + JSON.stringify(r, null, 2));

  const checagens = [
    ["the app uses the configured server", saida.includes("using the server")],
    ["no local server was started", !saida.includes("[vertice] server at")],
    ["the page came from the external server", r?.origem === `http://localhost:${porta}`],
    ["authenticated through the external server", r?.autenticado === true],
    ["joined the room", r?.sala === "PATIO"],
    ["signaling connected", r?.socketAberto === true],
    ["capture bridge allowed for this origin", r?.ponteFunciona === true],
    ["the external server stayed up", aindaNoAr],
  ];
  let failures = 0;
  for (const [name, ok] of checagens) {
    console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
    if (!ok) failures += 1;
  }
  console.log(
    `\n${checagens.length - failures}/${checagens.length} checks passed.`,
  );
  process.exit(failures ? 1 : 0);
});
