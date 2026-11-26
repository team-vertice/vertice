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
const port = process.env.PORT || "8640";
// A single, long tone: repeating a short file restarts the player and each restart is a real
// click, which the measurement would confuse with the defect.
const tom = "/tmp/vertice-tone440-longo.wav";
// The output switch takes place 30 s after the last non-zero sound: measure correctly in
// addition, there is room for the graph to be born before the listener enters.
const duracaoMs = 75000;
const fromSeconds = 40;

if (process.platform !== "linux") {
  console.log("Linux-specific test.");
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
const nullOutput = "vertice_teste_ouvinte";
const { execFileSync } = await import("node:child_process");
const moduloNulo = execFileSync("pactl", [
  "load-module",
  "module-null-sink",
  `sink_name=${nullOutput}`,
]).toString().trim();

// The click detector is glued to the front of the scripts at both ends.
const detector = join(projectRoot, "scripts", "stutter-detector.js");
const hostScript = "/tmp/vertice-script-stream-deafened.js";
writeFileSync(
  hostScript,
  readFileSync(detector, "utf8") +
    "\n" +
    readFileSync(join(projectRoot, "scripts", "drive-deaf-stream.js"), "utf8"),
);

const tocador = spawn(
  "bash",
  ["-c", `paplay ${tom}`],
  { detached: true, stdio: "ignore" },
);

const host = spawn(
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
      PORT: port,
      VERTICE_SEM_PWLINK: "1",
      VERTICE_TEST_ESCONDER: "1",
      VERTICE_TEST_KEEPALIVE: "1",
      VERTICE_TEST_SCRIPT: hostScript,
    },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let hostOutput = "";
host.stdout.on("data", (c) => (hostOutput += c));
host.stderr.on("data", (c) => (hostOutput += c));

const kill = (p) => {
  try {
    process.kill(-p.pid, "SIGKILL");
  } catch {
    p.kill("SIGKILL");
  }
};
function encerrar(code) {
  kill(tocador);
  kill(host);
  if (listener) kill(listener);
  spawn("bash", [
    "-c",
    `sleep 2; pkill -9 paplay; pactl unload-module ${moduloNulo}; pactl list short modules | grep -E 'vertice_system|vertice_mix' | cut -f1 | xargs -r -n1 pactl unload-module`,
  ]).on("exit", () => process.exit(code));
}

let listener = null;
const deadline = Date.now() + 90000;
while (!hostOutput.includes("RESULTADO ")) {
  if (Date.now() > deadline) {
    console.error("Failed: the host did not start streaming.\n" + hostOutput);
    encerrar(1);
  }
  await new Promise((r) => setTimeout(r, 300));
}
const host = JSON.parse(hostOutput.split("RESULTADO ")[1].split("\n")[0]);
console.log("host:", JSON.stringify(host));
if (
  !host.deafened ||
  !host.temAudioDoSistema ||
  host.exclusiveMode ||
  !(host.picoSurdo > 0.01)
) {
  console.error("Failed: the host did not become deaf while streaming sound through the graph.");
  encerrar(1);
}

listener = spawn(require("electron"), electronArgs([join(projectRoot, "scripts", "listener")]), {
  env: {
    ...env,
    VERTICE_URL: `http://localhost:${port}`,
    VERTICE_MEASURE: "measure-stutter.js",
    VERTICE_PRELUDE: detector,
    PULSE_SINK: nullOutput,
  },
  detached: true,
  stdio: ["ignore", "pipe", "pipe"],
});
let listenerOutput = "";
listener.stdout.on("data", (c) => (listenerOutput += c));
listener.stderr.on("data", (c) => (listenerOutput += c));
const prazoDoOuvinte = setTimeout(() => {
  console.error("Failed: the listener did not finish measuring.");
  encerrar(1);
}, duracaoMs + 90000);

listener.on("exit", () => {
  clearTimeout(prazoDoOuvinte);
  const line = listenerOutput.split("\n").find((l) => l.includes("LISTENER "));
  const r = line ? JSON.parse(line.split("LISTENER ")[1]) : null;
  if (!r?.windows) {
    console.error("Failed: no measurement from the listener.", JSON.stringify(r));
    encerrar(1);
    return;
  }
  // The host reports via the page's console, which the app passes on stderr.
  const hostSends = hostOutput
    .split("\n")
    .filter((l) => l.includes("CLICKS "))
    .map((l) => JSON.parse(l.split("CLICKS ")[1]));
  console.log("\nhost (since it became deaf)");
  console.log("atSeconds  graph pace  capture clicks  send clicks");
  for (const e of hostSends)
    console.log(
      `${String(e.atSeconds).padStart(5)}  ${String(e.graphPace).padStart(14)}  ${String(e.raw.clicks).padStart(18)}  ${String(e.sent.clicks).padStart(16)}`,
    );
  console.log("\nlistener");
  console.log("secs  invented%  clicks  worst error  amplitude");
  for (const j of r.windows)
    console.log(
      `${String(j.atSeconds).padStart(5)}  ${String(j.inventedPct).padStart(10)}  ${String(j.clicks).padStart(7)}  ${String(j.worstError).padStart(9)}  ${j.amplitude}`,
    );

  const late = r.windows.filter((j) => j.atSeconds >= fromSeconds);
  const lateSend = hostSends.filter((e) => e.atSeconds >= fromSeconds);
  const checks = [
    ["the measurement passed the 30 s when Chromium switches output", late.length >= 4],
    ["the host reported what it sent", lateSend.length >= 4],
    ["the stream sound keeps arriving", late.every((j) => j.amplitude > 0.05)],
    // Local network, no loss: a gap here came from the sender.
    ["no packet was missing", late.every((j) => j.inventedPct < 1)],
    ["the host sends sound without clicks",
      lateSend.every((e) => e.sent.clicks === 0)],
    ["the listener receives sound without clicks", late.every((j) => j.clicks === 0)],
  ];
  let failures = 0;
  for (const [name, ok] of checks) {
    console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
    if (!ok) failures += 1;
  }
  console.log(`${checks.length - failures}/${checks.length} checks passed.`);
  encerrar(failures ? 1 : 0);
});
