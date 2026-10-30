// "Who's talking" flag, with two real clients: one emits the tone in bursts and the other
// checks if the edge lights up and goes out together.
//
// Detection is local, made from received audio — so it needs to be measured on the side of
// those who watch, and not those who speak.
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const porta = process.env.PORT || "8300";
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const client = (name, extra, roteiro) => {
  rmSync(`/tmp/vertice-fala-${name}`, { recursive: true, force: true });
  return spawn(
    process.execPath,
    [
      join(projectRoot, "scripts", "launch.mjs"),
      "--no-dev",
      `--user-data-dir=/tmp/vertice-fala-${name}`,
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

const observador = client("obs", { PORT: porta }, "drive-observe-speech.js");
let saidaObs = "";
observador.stdout.on("data", (c) => (saidaObs += c));
observador.stderr.on("data", (c) => (saidaObs += c));

await new Promise((r) => setTimeout(r, 9000));
const falante = client(
  "fala",
  { VERTICE_SERVER: `http://localhost:${porta}` },
  "drive-speech-bursts.js",
);
let saidaFala = "";
falante.stdout.on("data", (c) => (saidaFala += c));
falante.stderr.on("data", (c) => (saidaFala += c));

const achar = (text) =>
  text.split("\n").find((linha) => linha.includes("RESULTADO "));
const prazo = Date.now() + 200000;
while (Date.now() < prazo && !achar(saidaObs))
  await new Promise((r) => setTimeout(r, 400));

const matar = (p) => {
  try {
    process.kill(-p.pid, "SIGKILL");
  } catch {
    p.kill("SIGKILL");
  }
};
matar(observador);
matar(falante);

const r = achar(saidaObs)
  ? JSON.parse(achar(saidaObs).split("RESULTADO ")[1])
  : null;
console.log("\n" + JSON.stringify(r, null, 2));

if (!r || r.erro) {
  console.error(`\nFailed: ${r?.erro ?? "the observer did not report anything"}`);
  console.error("\n--- speaker output ---\n" + saidaFala.slice(-2000));
  process.exit(1);
}

const checagens = [
  ["in silence nobody appears speaking", r.emSilencioNinguemMarcado === true],
  ["the border lights up when the other speaks", r.acendeuQuandoFalou === true],
  ["and does not flicker between syllables", r.ficouEstavelDuranteAFala === true],
  ["turns off when they stop", r.apagouNoSilencio === true],
  ["and lights up again on the next speech", r.acendeuDeNovo === true],
  ["a muted person never appears speaking", r.euNuncaMarquei === true],
];

let falhas = 0;
for (const [name, ok] of checagens) {
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
  if (!ok) falhas += 1;
}
console.log(`\n${checagens.length - falhas}/${checagens.length} checks passed.`);
process.exit(falhas ? 1 : 0);
