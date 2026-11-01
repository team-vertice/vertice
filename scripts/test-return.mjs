// Audio feedback, with two real clients: one shares screen + sound PC and the other speaks.
// Viewers' voices cannot return in the stream — this was the reported defect
// ("viewers hear themselves speaking").
import { spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const porta = process.env.PORT || "8240";
const tom = "/tmp/vertice-tone440.wav";

if (process.platform !== "linux") {
  console.log("Linux-specific test.");
  process.exit(0);
}
if (!existsSync(tom)) {
  const taxa = 48000;
  const quadros = taxa * 10;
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

const tocador = spawn(
  "bash",
  ["-c", `for i in 1 2 3 4 5 6 7 8; do paplay ${tom}; done`],
  { detached: true, stdio: "ignore" },
);

const client = (name, extra, roteiro) =>
  spawn(
    process.execPath,
    [
      join(projectRoot, "scripts", "launch.mjs"),
      "--no-dev",
      `--user-data-dir=/tmp/vertice-retorno-${name}`,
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

const a = client("a", { PORT: porta }, "drive-listen-return.js");
let saidaA = "";
a.stdout.on("data", (c) => (saidaA += c));
a.stderr.on("data", (c) => (saidaA += c));

const prazo = Date.now() + 150000;
while (!saidaA.includes("captura entregue")) {
  if (Date.now() > prazo) {
    console.error("Failed: the first client did not start streaming.");
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 300));
}

const b = client("b", { VERTICE_SERVER: `http://localhost:${porta}` }, "drive-speech.js");

const waitFor = async (f, ms) => {
  const endTime = Date.now() + ms;
  while (Date.now() < endTime) {
    const v = f();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 300));
  }
  return null;
};
const linha = await waitFor(
  () => saidaA.split("\n").find((l) => l.includes("RESULTADO ")),
  200000,
);
const matar = (p) => {
  try {
    process.kill(-p.pid, "SIGKILL");
  } catch {
    p.kill("SIGKILL");
  }
};
matar(a);
matar(b);
matar(tocador);

const r = linha ? JSON.parse(linha.split("RESULTADO ")[1]) : null;
if (!r) {
  console.error("Failed: the client did not return measurements.");
  console.error(saidaA.slice(-4000));
  process.exit(1);
}
if (r.error || r.erro) {
  console.error(`Failed: ${r.error || r.erro}`);
  process.exit(1);
}
console.log("\n" + JSON.stringify(r, null, 2));
const dB = (v) => v;

// What decides the criteria is the mode that APP used, not the environment variable: on an IC
// without pw-link the capture falls on the gate even without VERTICE_SEM_PWLINK.
const modoExclusivo = r.modoExclusivo === true;
const relatorio = r.relatorio;
// The gate is only open when the canceller proves the reduction; `protegido` is the same idea
// that the echo test uses for the undeleted path at the source.
const cancelouOBastante =
  Boolean(relatorio?.confiavel) && (relatorio?.reducao_dB ?? 0) >= 10;
const portaoFechou =
  typeof r.ganhoDoPortao === "number" && r.ganhoDoPortao < 0.05;

// Only the numbers that the mode criterion actually uses need exist: no exclusion at source,
// the voice may not even touch the device (this is the case with runner with virtual sink),
// and then there is no reference to measure.
const medidas = modoExclusivo
  ? [r.vozDoOutro_dB, r.vozNaSaida_dB, r.outroApp_dB]
  : [r.vozDoOutro_dB, r.outroApp_dB];
if (!medidas.every(Number.isFinite)) {
  console.error("Failed: the client returned incomplete audio measurements.");
  console.error(JSON.stringify(r));
  process.exit(1);
}

// Measures feedback against the reproduced voice itself: the level of another app varies
// depending on the audio device and is not a stable reference.
const checagens = modoExclusivo
  ? [
      // Linux with pw-link: the capture doesn't even see the app's sound, so the return it has
      // to be truly inaudible.
      ["the viewer's voice becomes inaudible", dB(r.vozDoOutro_dB) < -40],
      ["a voz retornada fica bem abaixo da voz reproduzida",
        dB(r.vozNaSaida_dB) - dB(r.vozDoOutro_dB) > 15],
      ["o som compartilhado continua passando", dB(r.outroApp_dB) > -70],
    ]
  : [
      // Without exclusion at source (pure PulseAudio, Windows, browser) what if can say is
      // that the protection has acted and that the sound of other apps continued passing. The
      // absolute level of return depends on the device — in a virtual sink there is no
      // acoustic path to measure.
      ["o cancelador reduziu o retorno", cancelouOBastante || portaoFechou],
      ["o som compartilhado continua passando", dB(r.outroApp_dB) > -70],
    ];
let falhas = 0;
for (const [name, ok] of checagens) {
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
  if (!ok) falhas += 1;
}
console.log(
  `\nmodo: ${modoExclusivo ? "exclusion at the source" : "gate (Linux fallback)"}`,
);
console.log(`${checagens.length - falhas}/${checagens.length} checks passed.`);
spawn("bash", [
  "-c",
  "sleep 2; pkill -9 paplay; pactl list short modules | grep -E 'vertice_system|vertice_mix' | cut -f1 | xargs -r -n1 pactl unload-module",
]).on("exit", () => process.exit(falhas ? 1 : 0));
