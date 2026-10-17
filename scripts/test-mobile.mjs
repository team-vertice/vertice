// Encaixe da interface no telefone, em pé e deitado.
//
// O app desktop tem janela mínima de 900x620, então estas medidas só existem
// pelo caminho do navegador — que é o mesmo cliente, sem a ponte de captura.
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

// Em pé e deitado: os dois têm regras próprias e quebram de formas diferentes.
const tamanhos = ["390x780", "780x390"];
const medidas = {};
for (const tamanho of tamanhos) {
  const janela = spawn(require("electron"), electronArgs([join(projectRoot, "scripts", "listener")]), {
    env: {
      ...env,
      VERTICE_URL: `http://localhost:${porta}`,
      VERTICE_SIZE: tamanho,
      VERTICE_MEASURE: "medir-mobile.js",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let saida = "";
  janela.stdout.on("data", (c) => (saida += c));
  janela.stderr.on("data", (c) => (saida += c));
  await new Promise((r) => janela.on("exit", r));
  const linha = saida.split("\n").find((l) => l.includes("LISTENER "));
  medidas[tamanho] = linha ? JSON.parse(linha.split("LISTENER ")[1]) : null;
}

try {
  process.kill(-servidor.pid, "SIGKILL");
} catch {
  servidor.kill("SIGKILL");
}

console.log("\n" + JSON.stringify(medidas, null, 2));

// Estes são os controles que precisam estar ao alcance em qualquer tamanho:
// sem eles a pessoa não fala, não se cala e não sai da sala.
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
for (const tamanho of tamanhos) {
  const m = medidas[tamanho];
  if (!m || m.erro) {
    checagens.push([`${tamanho}: a medição aconteceu`, false]);
    continue;
  }
  for (const alvo of essenciais)
    checagens.push([
      `${tamanho}: ${alvo} visível e dentro da tela`,
      Boolean(m.medidas?.[alvo]?.visivel && m.medidas[alvo].dentro),
    ]);
  checagens.push([
    `${tamanho}: o painel de áudio cabe na tela`,
    Boolean(m.medidas?.painelDeAudio?.visivel && m.medidas.painelDeAudio.dentro),
  ]);
  checagens.push([`${tamanho}: nada transborda para o lado`, m.rolagemHorizontal === false]);
  checagens.push([
    `${tamanho}: a página não fica mais alta que a tela`,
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
