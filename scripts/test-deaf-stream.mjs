// Sound of the transmission with those who share it deaf and with the window out of sight.
//
// Reported defect: "I go deaf when sharing the screen and, after a while, the audio of the
// transmission is cracked". Deaf, the reproduction graph rules exact zeros for output; after
// 30 s, Chromium changes the output real by a timer-driven one, which loses cycles with the
// window hidden, and the sound from the screen — processed in this same graph — comes out with
// holes.
//
// It runs in gate mode (without pw-link), which is the Windows way: this is where the sound
// from the screen passes through the graph. With exclusion at origin, the defect does not
// exist.
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { electronArgs } from "./electron-args.mjs";

const require = createRequire(import.meta.url);
const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const porta = process.env.PORT || "8640";
// A single, long tone: repeating a short file restarts the player and each restart is a real
// click, which the measurement would confuse with the defect.
const tom = "/tmp/vertice-tone440-longo.wav";
// The output switch takes place 30 s after the last non-zero sound: measure correctly in
// addition, there is room for the graph to be born before the listener enters.
const duracaoMs = 75000;
const aPartirDe_s = 40;

if (process.platform !== "linux") {
  console.log("Teste específico de Linux.");
  process.exit(0);
}
if (!existsSync(tom)) {
  const taxa = 48000;
  const quadros = taxa * 170;
  const data = Buffer.alloc(quadros * 4);
  for (let i = 0; i < quadros; i += 1) {
    const v = Math.round(16000 * Math.sin((2 * Math.PI * 440 * i) / taxa));
    data.writeInt16LE(v, i * 4);
    data.writeInt16LE(v, i * 4 + 2);
  }
  const cabecalho = Buffer.alloc(44);
  cabecalho.write("RIFF", 0);
  cabecalho.writeUInt32LE(36 + data.length, 4);
  cabecalho.write("WAVEfmt ", 8);
  cabecalho.writeUInt32LE(16, 16);
  cabecalho.writeUInt16LE(1, 20);
  cabecalho.writeUInt16LE(2, 22);
  cabecalho.writeUInt32LE(taxa, 24);
  cabecalho.writeUInt32LE(taxa * 4, 28);
  cabecalho.writeUInt16LE(4, 32);
  cabecalho.writeUInt16LE(16, 34);
  cabecalho.write("data", 36);
  cabecalho.writeUInt32LE(data.length, 40);
  writeFileSync(tom, Buffer.concat([cabecalho, data]));
}

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

// The listener runs on this same machine: if he played what he receives at the output default,
// the host catch would catch back and the loop through the network it would distort the tone
// on its own. It touches a null output.
const saidaNula = "vertice_teste_ouvinte";
const { execFileSync } = await import("node:child_process");
const moduloNulo = execFileSync("pactl", [
  "load-module",
  "module-null-sink",
  `sink_name=${saidaNula}`,
]).toString().trim();

// The click detector is glued to the front of the scripts at both ends.
const detector = join(projectRoot, "scripts", "detector-de-estalo.js");
const roteiroDoAnfitriao = "/tmp/vertice-roteiro-transmite-surdo.js";
writeFileSync(
  roteiroDoAnfitriao,
  readFileSync(detector, "utf8") +
    "\n" +
    readFileSync(join(projectRoot, "scripts", "drive-transmite-surdo.js"), "utf8"),
);

const tocador = spawn(
  "bash",
  ["-c", `paplay ${tom}`],
  { detached: true, stdio: "ignore" },
);

const anfitriao = spawn(
  process.execPath,
  [
    join(projectRoot, "scripts", "launch.mjs"),
    "--no-dev",
    "--user-data-dir=/tmp/vertice-transmissao-surda",
  ],
  {
    cwd: projectRoot,
    env: {
      ...env,
      PORT: porta,
      VERTICE_SEM_PWLINK: "1",
      VERTICE_TEST_ESCONDER: "1",
      VERTICE_TEST_KEEPALIVE: "1",
      VERTICE_TEST_SCRIPT: roteiroDoAnfitriao,
    },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let saidaDoAnfitriao = "";
anfitriao.stdout.on("data", (c) => (saidaDoAnfitriao += c));
anfitriao.stderr.on("data", (c) => (saidaDoAnfitriao += c));

const matar = (p) => {
  try {
    process.kill(-p.pid, "SIGKILL");
  } catch {
    p.kill("SIGKILL");
  }
};
function encerrar(codigo) {
  matar(tocador);
  matar(anfitriao);
  if (ouvinte) matar(ouvinte);
  spawn("bash", [
    "-c",
    `sleep 2; pkill -9 paplay; pactl unload-module ${moduloNulo}; pactl list short modules | grep -E 'vertice_system|vertice_mix' | cut -f1 | xargs -r -n1 pactl unload-module`,
  ]).on("exit", () => process.exit(codigo));
}

let ouvinte = null;
const prazo = Date.now() + 90000;
while (!saidaDoAnfitriao.includes("RESULTADO ")) {
  if (Date.now() > prazo) {
    console.error("Falhou: o anfitrião não começou a transmitir.\n" + saidaDoAnfitriao);
    encerrar(1);
  }
  await new Promise((r) => setTimeout(r, 300));
}
const doAnfitriao = JSON.parse(saidaDoAnfitriao.split("RESULTADO ")[1].split("\n")[0]);
console.log("anfitrião:", JSON.stringify(doAnfitriao));
if (
  !doAnfitriao.surdo ||
  !doAnfitriao.temAudioDoSistema ||
  doAnfitriao.modoExclusivo ||
  !(doAnfitriao.picoSurdo > 0.01)
) {
  console.error("Falhou: o anfitrião não ficou surdo transmitindo som pelo grafo.");
  encerrar(1);
}

ouvinte = spawn(require("electron"), electronArgs([join(projectRoot, "scripts", "listener")]), {
  env: {
    ...env,
    VERTICE_URL: `http://localhost:${porta}`,
    VERTICE_MEASURE: "medir-picote.js",
    VERTICE_PRELUDE: detector,
    PULSE_SINK: saidaNula,
  },
  detached: true,
  stdio: ["ignore", "pipe", "pipe"],
});
let saidaDoOuvinte = "";
ouvinte.stdout.on("data", (c) => (saidaDoOuvinte += c));
ouvinte.stderr.on("data", (c) => (saidaDoOuvinte += c));
const prazoDoOuvinte = setTimeout(() => {
  console.error("Falhou: o ouvinte não terminou a medição.");
  encerrar(1);
}, duracaoMs + 90000);

ouvinte.on("exit", () => {
  clearTimeout(prazoDoOuvinte);
  const linha = saidaDoOuvinte.split("\n").find((l) => l.includes("LISTENER "));
  const r = linha ? JSON.parse(linha.split("LISTENER ")[1]) : null;
  if (!r?.janelas) {
    console.error("Falhou: sem medição do ouvinte.", JSON.stringify(r));
    encerrar(1);
    return;
  }
  // The host reports via the page's console, which the app passes on stderr.
  const doEnvio = saidaDoAnfitriao
    .split("\n")
    .filter((l) => l.includes("ESTALOS "))
    .map((l) => JSON.parse(l.split("ESTALOS ")[1]));
  console.log("\nanfitrião (desde que ficou surdo)");
  console.log("aos_s  ritmo do grafo  estalos na captura  estalos no envio");
  for (const e of doEnvio)
    console.log(
      `${String(e.aos_s).padStart(5)}  ${String(e.ritmoDoGrafo).padStart(14)}  ${String(e.bruto.estalos).padStart(18)}  ${String(e.enviado.estalos).padStart(16)}`,
    );
  console.log("\nouvinte");
  console.log("aos_s  inventado%  estalos  pior erro  amplitude");
  for (const j of r.janelas)
    console.log(
      `${String(j.aos_s).padStart(5)}  ${String(j.inventado_pct).padStart(10)}  ${String(j.estalos).padStart(7)}  ${String(j.piorErro).padStart(9)}  ${j.amplitude}`,
    );

  const tarde = r.janelas.filter((j) => j.aos_s >= aPartirDe_s);
  const envioTarde = doEnvio.filter((e) => e.aos_s >= aPartirDe_s);
  const checagens = [
    ["a medição passou dos 30 s em que o Chromium troca a saída", tarde.length >= 4],
    ["o anfitrião relatou o que enviou", envioTarde.length >= 4],
    ["o som da transmissão continua chegando", tarde.every((j) => j.amplitude > 0.05)],
    // Rede local, sem perda: buraco aqui veio de quem envia.
    ["nenhum pacote faltou", tarde.every((j) => j.inventado_pct < 1)],
    ["o anfitrião envia o som sem estalos",
      envioTarde.every((e) => e.enviado.estalos === 0)],
    ["o ouvinte recebe o som sem estalos", tarde.every((j) => j.estalos === 0)],
  ];
  let failures = 0;
  for (const [nome, ok] of checagens) {
    console.log(`${ok ? "  ok  " : " FALHA"} ${nome}`);
    if (!ok) failures += 1;
  }
  console.log(`${checagens.length - failures}/${checagens.length} verificações passaram.`);
  encerrar(failures ? 1 : 0);
});
