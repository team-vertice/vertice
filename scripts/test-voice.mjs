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
const port = process.env.PORT || "8260";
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

const listener = client("a", { PORT: port }, "drive-listen-voice.js");
let outputA = "";
listener.stdout.on("data", (c) => (outputA += c));
listener.stderr.on("data", (c) => (outputA += c));

await new Promise((r) => setTimeout(r, 9000));
const speaker = client(
  "b",
  { VERTICE_SERVER: `http://localhost:${port}` },
  "drive-speech.js",
);
let outputB = "";
speaker.stdout.on("data", (c) => (outputB += c));
speaker.stderr.on("data", (c) => (outputB += c));

// Expect both ends: the measurement of those who listen and the report of those who speak.
// Without wait until two, the speaker's report would arrive late and the checks that depend on
// it would fail without any defect.
const deadline = Date.now() + 200000;
let line = null;
let linhaDoFalante = null;
let linhaDoGanho = null;
while (Date.now() < deadline && !(line && linhaDoFalante && linhaDoGanho)) {
  line ??= outputA.split("\n").find((l) => l.includes("RESULT "));
  linhaDoFalante ??= outputB.split("\n").find((l) => l.includes("FALANTE "));
  linhaDoGanho ??= outputB.split("\n").find((l) => l.includes("GANHO "));
  await new Promise((r) => setTimeout(r, 400));
}

const kill = (p) => {
  try {
    process.kill(-p.pid, "SIGKILL");
  } catch {
    p.kill("SIGKILL");
  }
};
kill(listener);
kill(speaker);

const r = line ? JSON.parse(line.split("RESULT ")[1]) : null;
const f = linhaDoFalante
  ? JSON.parse(linhaDoFalante.split("FALANTE ")[1])
  : null;
const g = linhaDoGanho ? JSON.parse(linhaDoGanho.split("GANHO ")[1]) : null;
console.log("\n" + JSON.stringify({ listener: r, speaker: f, gain: g }, null, 2));

if (!r || r.error || !f) {
  // Without a report from one of the ends, it is not possible to judge anything: it shows what
  // came out.
  console.error(`\nFailed: ${r?.error ?? "one side did not report"}`);
  console.error("\n--- speaker output ---\n" + outputB.slice(-3000));
  process.exit(1);
}

const checks = [
  ["voice arrives with signal", r.fundamental_dB > -50],
  ["arrives clean, without audible distortion", r.purityDb > 30],
  ["the background stays well below the voice", r.signalToNoiseDb > 30],
  ["does not cut out: every measured window has sound", r.windowsWithSound === r.totalWindows],
  ["the volume does not oscillate", r.minimumPeak > r.averagePeak * 0.5],
  ["the sensitivity control responds", f?.changed === true],
  // The threshold is amplitude: the control shows 10%, below it has to be 0.1. With the wrong
  // unit it would become 10, which no voice reaches, and the gate would close forever.
  ["sensitivity becomes amplitude, not the control position",
    f?.threshold > 0 && f?.threshold <= 1],
  ["with sensitivity on, the gate stays open for speech",
    (f?.gate ?? 0) > 0.5],
  ["and voice keeps arriving on the other side", (r.averagePeak ?? 0) > 0.02],

  // Microphone gain: changes what OTHERS hear.
  ["microphone gain is applied in the graph",
    g?.previous > 0 && Math.abs(g.applied / g.previous - 2) < 0.01],
  ["doubling the gain doubles what arrives on the other side",
    (r.gainRatio ?? 0) > 1.6 && (r.gainRatio ?? 0) < 2.6],
];

let failures = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
  if (!ok) failures += 1;
}
console.log(`\n${checks.length - failures}/${checks.length} checks passed.`);
process.exit(failures ? 1 : 0);
