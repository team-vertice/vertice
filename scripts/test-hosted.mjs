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

const servidor = spawn(process.execPath, [join(projectRoot, "server", "server.js")], {
  cwd: projectRoot,
  env: { ...env, PORT: porta },
  detached: true,
  stdio: ["ignore", "pipe", "pipe"],
});
let logDoServidor = "";
servidor.stdout.on("data", (chunk) => (logDoServidor += chunk.toString()));

const portaAberta = (port) =>
  new Promise((resolve) => {
    const socket = createConnection({ host: "127.0.0.1", port: Number(port) });
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => (socket.destroy(), resolve(false)));
  });

const prazo = Date.now() + 15000;
while (!(await portaAberta(porta))) {
  if (Date.now() > prazo) {
    console.error("Falhou: o servidor não subiu.");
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
  console.error("Falhou: o app não respondeu a tempo.");
  matar(app);
  matar(servidor);
  process.exit(1);
}, 120000);

app.on("exit", async () => {
  clearTimeout(limite);
  const linha = saida.split("\n").find((item) => item.includes("RESULTADO "));
  const r = linha ? JSON.parse(linha.split("RESULTADO ")[1]) : null;
  const aindaNoAr = await portaAberta(porta);
  matar(servidor);
  console.log("\n" + JSON.stringify(r, null, 2));

  const checagens = [
    ["o app usa o servidor configurado", saida.includes("usando o servidor")],
    ["nenhum servidor local foi iniciado", !saida.includes("[vertice] servidor em")],
    ["a página veio do servidor externo", r?.origem === `http://localhost:${porta}`],
    ["autenticou pelo servidor externo", r?.autenticado === true],
    ["entrou na sala", r?.sala === "PATIO"],
    ["sinalização conectada", r?.socketAberto === true],
    ["ponte de captura liberada para essa origem", r?.ponteFunciona === true],
    ["o servidor externo seguiu no ar", aindaNoAr],
  ];
  let failures = 0;
  for (const [nome, ok] of checagens) {
    console.log(`${ok ? "  ok  " : " FALHA"} ${nome}`);
    if (!ok) failures += 1;
  }
  console.log(
    `\n${checagens.length - failures}/${checagens.length} verificações passaram.`,
  );
  process.exit(failures ? 1 : 0);
});
