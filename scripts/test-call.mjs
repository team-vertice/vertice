// Proof that the system's audio reaches the other participant: upload the app (host sharing
// screen + PC sound), connects a second client to the same server and measures the audio level
// received by WebRTC.
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { electronArgs } from "./electron-args.mjs";

const require = createRequire(import.meta.url);
const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const port =
  process.env.PORT || String(8300 + Math.floor(Math.random() * 500));
const dataDir = mkdtempSync(join(tmpdir(), "vertice-call-data-"));
const userDataDir = mkdtempSync(join(tmpdir(), "vertice-call-user-"));
const tone = join(tmpdir(), "vertice-tone-call.wav");
if (!existsSync(tone)) {
  const rate = 48000;
  const frames = rate * 10;
  const data = Buffer.alloc(frames * 4);
  for (let i = 0; i < frames; i += 1) {
    const value = Math.round(16000 * Math.sin((2 * Math.PI * 440 * i) / rate));
    data.writeInt16LE(value, i * 4);
    data.writeInt16LE(value, i * 4 + 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  writeFileSync(tone, Buffer.concat([header, data]));
}

// The second client lives in scripts/listener (real files: mount the script inside a nested
// template corrupted escape sequences).
const listenerDir = join(projectRoot, "scripts", "listener");

const electronBinary = require("electron");
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const testarEmpacotado = process.env.VERTICE_TEST_PACKAGED === "1";
const hostExecutable = testarEmpacotado
  ? join(projectRoot, "dist", "win-unpacked", "Vértice.exe")
  : process.execPath;
const hostArguments = testarEmpacotado
  ? [`--user-data-dir=${userDataDir}`]
  : [
      join(projectRoot, "scripts", "launch.mjs"),
      "--no-dev",
      `--user-data-dir=${userDataDir}`,
    ];

const player =
  process.platform === "win32"
    ? spawn(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          `$player = New-Object System.Media.SoundPlayer '${tone.replaceAll("'", "''")}'; while ($true) { $player.PlaySync() }`,
        ],
        { stdio: "ignore" },
      )
    : spawn("bash", ["-c", `for i in 1 2 3 4 5 6 7 8; do paplay '${tone}'; done`], {
        detached: true,
        stdio: "ignore",
      });

const host = spawn(
  hostExecutable,
  hostArguments,
  {
    cwd: projectRoot,
    env: {
      ...env,
      PORT: port,
      VERTICE_CHAT_DADOS: dataDir,
      VERTICE_TEST_KEEPALIVE: "1",
      VERTICE_TEST_SCREEN_ONLY: "1",
      VERTICE_TEST_SCREEN_TIMEOUT_MS: "20000",
      VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", "drive-share-audio.js"),
    },
    // Own group: killing only the launcher would leave the Electron son alive holding the port
    // and the virtual audio source.
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  },
);

let hostOutput = "";
host.stdout.on("data", (chunk) => {
  hostOutput += chunk.toString();
  process.stdout.write(chunk);
});
host.stderr.on("data", (chunk) => (hostOutput += chunk.toString()));

function killGroup(child) {
  if (process.platform === "win32") {
    try {
      execFileSync("taskkill.exe", ["/pid", String(child.pid), "/t", "/f"], {
        stdio: "ignore",
      });
    } catch {
      /* already stopped */
    }
    return;
  }
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}

function finish(code) {
  killGroup(player);
  if (process.platform !== "win32")
    spawn("pkill", ["-f", "paplay"], { stdio: "ignore" });
  killGroup(host);
  if (process.platform === "win32") {
    process.exit(code);
  }
  // Forcibly killed, the app does not run before-quit and leaves the audio modules loaded.
  // Wait for the process to disappear before cleaning, otherwise cleaning run while he's still
  // alive.
  spawn("bash", [
    "-c",
    `sleep 2; rm -rf ${JSON.stringify(dataDir)} ${JSON.stringify(userDataDir)}; ` +
      "pactl list short modules | grep -E 'vertice_system|vertice_mix' | cut -f1 | xargs -r -n1 pactl unload-module",
  ]).on("exit", () => process.exit(code));
}

// Wait for the host to announce that he is already sharing.
const deadline = Date.now() + 60000;
while (!hostOutput.includes("RESULT ")) {
  if (Date.now() > deadline) {
    console.error("Failed: the host did not start sharing.");
    finish(1);
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
}
const hostResult = JSON.parse(
  hostOutput.split("RESULT ")[1].split("\n")[0],
);
console.log("host:", JSON.stringify(hostResult));

// The server may have picked another port when the chosen one was taken; the
// address it announced is the one both clients must use.
const announced = hostOutput.match(/server at (http:\/\/\S+)/)?.[1];
const listenerUrl = announced || `http://localhost:${port}`;

const listener = spawn(electronBinary, electronArgs([listenerDir]), {
  env: { ...env, VERTICE_URL: listenerUrl, VERTICE_AUDIO_ONLY: "1" },
  detached: true,
  stdio: ["ignore", "pipe", "pipe"],
});
let listenerOutput = "";
listener.stdout.on("data", (chunk) => (listenerOutput += chunk.toString()));
listener.stderr.on("data", (chunk) => (listenerOutput += chunk.toString()));

listener.on("exit", () => {
  const line = listenerOutput.split("\n").find((item) => item.includes("LISTENER "));
  const result = line ? JSON.parse(line.split("LISTENER ")[1]) : null;
  console.log("\nouvinte:", JSON.stringify(result, null, 2));
  const ok =
    hostResult.compartilhando &&
    hostResult.temAudioDoSistema &&
    result?.heardHost &&
    result?.somDoSistema_dB > -55 &&
    result?.streamAudio?.chegou &&
    result?.tracksRecebidas?.includes("video");
  console.log(
    ok
      ? "\nOK: the second participant received system audio and the screen."
      : "\nFailed: system audio did not reach the other participant.",
  );
  finish(ok ? 0 : 1);
});
