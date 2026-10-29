// Interface fit on the phone, standing and lying down.
//
// The desktop app has a minimum window of 900x620, so these measurements only exist via the
// browser path — which is the same client, without the capture bridge.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { electronArgs } from "./electron-args.mjs";

const require = createRequire(new URL("../package.json", import.meta.url));
const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const porta = process.env.PORT || "8480";
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const servidor = spawn(process.execPath, [join(projectRoot, "server", "server.js")], {
  cwd: projectRoot,
  env: { ...env, PORT: porta },
  detached: true,
  stdio: "ignore",
});
await new Promise((r) => setTimeout(r, 1500));

// Standing and lying down: both have their own rules and break them in different ways.
const tamanhos = ["390x780", "780x390"];
const medidas = {};
for (const size of tamanhos) {
  const appWindow = spawn(require("electron"), electronArgs([join(projectRoot, "scripts", "listener")]), {
    env: {
      ...env,
      VERTICE_URL: `http://localhost:${porta}`,
      VERTICE_SIZE: size,
      VERTICE_MEASURE: "measure-mobile.js",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  appWindow.stdout.on("data", (c) => (output += c));
  appWindow.stderr.on("data", (c) => (output += c));
  await new Promise((r) => appWindow.on("exit", r));
  const linha = output.split("\n").find((l) => l.includes("LISTENER "));
  medidas[size] = linha ? JSON.parse(linha.split("LISTENER ")[1]) : null;
}

try {
  process.kill(-servidor.pid, "SIGKILL");
} catch {
  servidor.kill("SIGKILL");
}

console.log("\n" + JSON.stringify(medidas, null, 2));

// These are the controls that need to be within reach at any size: Without them, the person
// doesn't speak, doesn't shut up and doesn't leave the room.
const essenciais = [
  "microfone",
  "surdez",
  "ajustesDeAudio",
  "tela",
  "sair",
  "conta",
  "criarSala",
  "ping",
  "participantes",
];

const checagens = [];
for (const size of tamanhos) {
  const m = medidas[size];
  if (!m || m.erro) {
    checagens.push([`${size}: a medição aconteceu`, false]);
    continue;
  }
  for (const alvo of essenciais)
    checagens.push([
      `${size}: ${alvo} visível e dentro da tela`,
      Boolean(m.medidas?.[alvo]?.visivel && m.medidas[alvo].dentro),
    ]);
  checagens.push([
    `${size}: o painel de áudio cabe na tela`,
    Boolean(m.medidas?.painelDeAudio?.visivel && m.medidas.painelDeAudio.dentro),
  ]);
  checagens.push([`${size}: nada transborda para o lado`, m.rolagemHorizontal === false]);
  checagens.push([
    `${size}: a página não fica mais alta que a tela`,
    m.alturaDoDocumento <= m.janela[1] + 1,
  ]);
}

let falhas = 0;
for (const [nome, ok] of checagens) {
  console.log(`${ok ? "  ok  " : " FALHA"} ${nome}`);
  if (!ok) falhas += 1;
}
console.log(`\n${checagens.length - falhas}/${checagens.length} verificações passaram.`);
process.exit(falhas ? 1 : 0);
