// End-to-end voice quality, with two real clients: one speaks one pure tone through the actual
// path of the microphone and the other measures what it received.
//
// "Robotic" is not an opinion: distortion spreads energy across harmonics and rest of the
// spectrum, and peaking leaves windows muted. This is what is measured here.
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const porta = process.env.PORT || "8260";
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const client = (name, extra, roteiro) => {
  // Clean state: preferences left over from a previous run would do the control is already at
  // the value that the test will request, and then React would ignore the change — the test
  // would pass without having exercised anything.
  rmSync(`/tmp/vertice-voz-${name}`, { recursive: true, force: true });
  return spawn(
    process.execPath,
    [
      join(projectRoot, "scripts", "launch.mjs"),
      "--no-dev",
      `--user-data-dir=/tmp/vertice-voz-${name}`,
    ],
    {
      cwd: projectRoot,
      env: {
        ...env,
        ...extra,
        VERTICE_TEST_KEEPALIVE: "1",
        VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", roteiro),
      },
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
};

const ouvinte = client("a", { PORT: porta }, "drive-listen-voice.js");
let saidaA = "";
ouvinte.stdout.on("data", (c) => (saidaA += c));
ouvinte.stderr.on("data", (c) => (saidaA += c));

await new Promise((r) => setTimeout(r, 9000));
const falante = client(
  "b",
  { VERTICE_SERVER: `http://localhost:${porta}` },
  "drive-speech.js",
);
let saidaB = "";
falante.stdout.on("data", (c) => (saidaB += c));
falante.stderr.on("data", (c) => (saidaB += c));

// Expect both ends: the measurement of those who listen and the report of those who speak.
// Without wait until two, the speaker's report would arrive late and the checks that depend on
// it would fail without any defect.
const prazo = Date.now() + 200000;
let linha = null;
let linhaDoFalante = null;
let linhaDoGanho = null;
while (Date.now() < prazo && !(linha && linhaDoFalante && linhaDoGanho)) {
  linha ??= saidaA.split("\n").find((l) => l.includes("RESULTADO "));
  linhaDoFalante ??= saidaB.split("\n").find((l) => l.includes("FALANTE "));
  linhaDoGanho ??= saidaB.split("\n").find((l) => l.includes("GANHO "));
  await new Promise((r) => setTimeout(r, 400));
}

const matar = (p) => {
  try {
    process.kill(-p.pid, "SIGKILL");
  } catch {
    p.kill("SIGKILL");
  }
};
matar(ouvinte);
matar(falante);

const r = linha ? JSON.parse(linha.split("RESULTADO ")[1]) : null;
const f = linhaDoFalante
  ? JSON.parse(linhaDoFalante.split("FALANTE ")[1])
  : null;
const g = linhaDoGanho ? JSON.parse(linhaDoGanho.split("GANHO ")[1]) : null;
console.log("\n" + JSON.stringify({ ouvinte: r, falante: f, ganho: g }, null, 2));

if (!r || r.erro || !f) {
  // Without a report from one of the ends, it is not possible to judge anything: it shows what
  // came out.
  console.error(`\nFailed: ${r?.erro ?? "one side did not report"}`);
  console.error("\n--- speaker output ---\n" + saidaB.slice(-3000));
  process.exit(1);
}

const checagens = [
  ["voice arrives with signal", r.fundamental_dB > -50],
  ["arrives clean, without audible distortion", r.pureza_dB > 30],
  ["o fundo fica bem abaixo da voz", r.relacaoSinalRuido_dB > 30],
  ["does not cut out: every measured window has sound", r.janelasComSom === r.janelasTotais],
  ["the volume does not oscillate", r.picoMinimo > r.picoMedio * 0.5],
  ["o controle de sensibilidade responde", f?.mudou === true],
  // The threshold is amplitude: the control shows 10%, below it has to be 0.1. With the wrong
  // unit it would become 10, which no voice reaches, and the gate would close forever.
  ["sensitivity becomes amplitude, not the control position",
    f?.limiar > 0 && f?.limiar <= 1],
  ["with sensitivity on, the gate stays open for speech",
    (f?.portao ?? 0) > 0.5],
  ["and voice keeps arriving on the other side", (r.picoMedio ?? 0) > 0.02],

  // Ganho do microfone: muda o que os OUTROS ouvem.
  ["microphone gain is applied in the graph", g?.aplicado === 2],
  ["doubling the gain doubles what arrives on the other side",
    (r.razaoDoGanho ?? 0) > 1.6 && (r.razaoDoGanho ?? 0) < 2.6],
];

let falhas = 0;
for (const [name, ok] of checagens) {
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
  if (!ok) falhas += 1;
}
console.log(`\n${checagens.length - falhas}/${checagens.length} checks passed.`);
process.exit(falhas ? 1 : 0);
