// Prova de que o áudio do sistema chega ao outro participante: sobe o app
// (anfitrião compartilhando tela + som do PC), conecta um segundo cliente ao
// mesmo servidor e mede o nível do áudio recebido por WebRTC.
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { electronArgs } from "./electron-args.mjs";

const require = createRequire(import.meta.url);
const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const port = process.env.PORT || "8123";
const url = `http://localhost:${port}`;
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

// O segundo cliente vive em scripts/listener (arquivos de verdade: montar o
// script dentro de um template aninhado corrompia as sequências de escape).
const listenerDir = join(projectRoot, "scripts", "listener");

const electronBinary = require("electron");
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const userDataDir = join(tmpdir(), "vertice-teste-call");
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
      VERTICE_TEST_KEEPALIVE: "1",
      VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", "drive-share-audio.js"),
    },
    // Grupo próprio: matar só o lançador deixaria o Electron filho vivo
    // segurando a porta e a source virtual de áudio.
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
  // Morto à força, o app não roda o before-quit e deixa os módulos de áudio
  // carregados. Espera o processo sumir antes de limpar, senão a limpeza
  // corre enquanto ele ainda está vivo.
  spawn("bash", [
    "-c",
    "sleep 2; pactl list short modules | grep -E 'vertice_system|vertice_mix' | cut -f1 | xargs -r -n1 pactl unload-module",
  ]).on("exit", () => process.exit(code));
}

// Espera o anfitrião anunciar que já está compartilhando.
const deadline = Date.now() + 60000;
while (!hostOutput.includes("RESULTADO ")) {
  if (Date.now() > deadline) {
    console.error("Falhou: o anfitrião não começou a compartilhar.");
    finish(1);
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
}
const hostResult = JSON.parse(
  hostOutput.split("RESULTADO ")[1].split("\n")[0],
);
console.log("anfitrião:", JSON.stringify(hostResult));

const listener = spawn(electronBinary, electronArgs([listenerDir]), {
  env: { ...env, VERTICE_URL: url, VERTICE_AUDIO_ONLY: "1" },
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
    result?.ouviuOAnfitriao &&
    result?.somDoSistema_dB > -55 &&
    result?.audioDaTransmissao?.chegou &&
    result?.tracksRecebidas?.includes("video");
  console.log(
    ok
      ? "\nOK: o segundo participante recebeu o áudio do sistema e a tela."
      : "\nFalhou: o áudio do sistema não chegou ao outro participante.",
  );
  finish(ok ? 0 : 1);
});
