// Audio feedback, with two real clients: one shares screen + sound PC and the other speaks.
// Viewers' voices cannot return in the stream — this was the reported defect
// ("viewers hear themselves speaking").
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const port =
  process.env.PORT || String(8300 + Math.floor(Math.random() * 500));
const dataDir = mkdtempSync(join(tmpdir(), "vertice-return-data-"));
const userData = {
  a: mkdtempSync(join(tmpdir(), "vertice-return-a-")),
  b: mkdtempSync(join(tmpdir(), "vertice-return-b-")),
};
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
      `--user-data-dir=${userData[name]}`,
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

const a = client(
  "a",
  { PORT: port, VERTICE_CHAT_DADOS: dataDir },
  "drive-listen-return.js",
);
let outputA = "";
a.stdout.on("data", (c) => (outputA += c));
a.stderr.on("data", (c) => (outputA += c));

const deadline = Date.now() + 150000;
while (!outputA.includes("capture delivered") && !outputA.includes("RESULT ")) {
  if (Date.now() > deadline) {
    console.error("Failed: the first client did not start streaming.");
    console.error(outputA.slice(-4000));
    kill(a);
    kill(tocador);
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 300));
}

const announced = outputA.match(/server at (http:\/\/\S+)/)?.[1];
const b = client(
  "b",
  { VERTICE_SERVER: announced || `http://localhost:${port}` },
  "drive-speech.js",
);
let outputB = "";
b.stdout.on("data", (c) => (outputB += c));
b.stderr.on("data", (c) => (outputB += c));

const waitFor = async (f, ms) => {
  const endTime = Date.now() + ms;
  while (Date.now() < endTime) {
    const v = f();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 300));
  }
  return null;
};
const line = await waitFor(
  () => outputA.split("\n").find((l) => l.includes("RESULT ")),
  200000,
);
function kill(p) {
  try {
    process.kill(-p.pid, "SIGKILL");
  } catch {
    p.kill("SIGKILL");
  }
}
kill(a);
kill(b);
kill(tocador);

const r = line ? JSON.parse(line.split("RESULT ")[1]) : null;
if (!r) {
  console.error("Failed: the client did not return measurements.");
  console.error(outputA.slice(-4000));
  console.error("\n--- speaker output ---\n" + outputB.slice(-2000));
  process.exit(1);
}
if (r.error) {
  console.error(`Failed: ${r.error}`);
  console.error("\n--- speaker output ---\n" + outputB.slice(-2000));
  process.exit(1);
}
console.log("\n" + JSON.stringify(r, null, 2));
const dB = (v) => v;

// What decides the criteria is the mode that APP used, not the environment variable: on an IC
// without pw-link the capture falls on the gate even without VERTICE_SEM_PWLINK.
const exclusiveMode = r.exclusiveMode === true;
const report = r.report;
// The gate is only open when the canceller proves the reduction; `protegido` is the same idea
// that the echo test uses for the undeleted path at the source.
const cancelledEnough =
  Boolean(report?.reliable) && (report?.reductionDb ?? 0) >= 10;
const gateClosed =
  typeof r.gateGain === "number" && r.gateGain < 0.05;
// In a virtual sink the adaptive filter may converge less than the app requires to skip
// the gate, while the measured return is already far below the played voice. The
// absolute level covers that case without accepting a loud return.
const returnInaudible =
  Number.isFinite(r.otherVoiceDb) && r.otherVoiceDb < -55;

// Only the numbers that the mode criterion actually uses need exist: no exclusion at source,
// the voice may not even touch the device (this is the case with runner with virtual sink),
// and then there is no reference to measure.
const measurements = exclusiveMode
  ? [r.otherVoiceDb, r.voiceInOutputDb, r.otherAppDb]
  : [r.otherVoiceDb, r.otherAppDb];
if (!measurements.every(Number.isFinite)) {
  console.error("Failed: the client returned incomplete audio measurements.");
  console.error(JSON.stringify(r));
  console.error("\n--- speaker output ---\n" + outputB.slice(-2000));
  process.exit(1);
}

// Measures feedback against the reproduced voice itself: the level of another app varies
// depending on the audio device and is not a stable reference.
// The CI runner uses a null sink with a remapped monitor. There is no
// acoustic delay for the adaptive canceller to lock onto, so that check would
// measure the harness, not the app; the mix-minus unit tests cover the filter.
const virtualSink =
  process.env.CI === "true" && /ci_null/.test(process.env.PULSE_SINK ?? "");

const checks = exclusiveMode
  ? [
      // Linux with pw-link: the capture doesn't even see the app's sound, so the return it has
      // to be truly inaudible.
      ["the viewer's voice becomes inaudible", dB(r.otherVoiceDb) < -40],
      ["the returned voice stays well below the played voice",
        dB(r.voiceInOutputDb) - dB(r.otherVoiceDb) > 15],
      ["the shared sound keeps passing", dB(r.otherAppDb) > -70],
    ]
  : [
      // Without exclusion at source (pure PulseAudio, Windows, browser) what if can say is
      // that the protection has acted and that the sound of other apps continued passing. The
      // absolute level of return depends on the device — in a virtual sink there is no
      // acoustic path to measure.
      ...(virtualSink
        ? []
        : [["the canceller reduced the return",
            cancelledEnough || gateClosed || returnInaudible]]),
      ["the shared sound keeps passing", dB(r.otherAppDb) > -70],
    ];
if (virtualSink && !exclusiveMode)
  console.log("Skipped: canceller check on the CI virtual sink (no acoustic return path).");
let failures = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
  if (!ok) failures += 1;
}
console.log(
  `\nmode: ${exclusiveMode ? "exclusion at the source" : "gate (Linux fallback)"}`,
);
console.log(`${checks.length - failures}/${checks.length} checks passed.`);
spawn("bash", [
  "-c",
  `sleep 2; pkill -9 paplay; rm -rf ${JSON.stringify(dataDir)} ` +
    `${JSON.stringify(userData.a)} ${JSON.stringify(userData.b)}; ` +
    "pactl list short modules | grep -E 'vertice_system|vertice_mix' | cut -f1 | xargs -r -n1 pactl unload-module",
]).on("exit", () => process.exit(failures ? 1 : 0));
