// Prova de que o áudio do sistema chega ao outro participante: sobe o app
// (anfitrião compartilhando tela + som do PC), conecta um segundo cliente ao
// mesmo servidor e mede o nível do áudio recebido por WebRTC.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const port = process.env.PORT || "8123";
const url = `http://localhost:${port}`;
const tone = "/tmp/vertice-tone.wav";

// O segundo cliente vive em scripts/listener (arquivos de verdade: montar o
// script dentro de um template aninhado corrompia as sequências de escape).
const listenerDir = join(projectRoot, "scripts", "listener");

const electronBinary = require("electron");
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const player = spawn("bash", ["-c", `for i in 1 2 3 4 5 6 7 8; do paplay ${tone}; done`], {
  detached: true,
  stdio: "ignore",
});

const host = spawn(
  process.execPath,
  [
    join(projectRoot, "scripts", "launch.mjs"),
    "--no-dev",
    // userData próprio: sem isto o teste herdaria o servidor configurado na máquina.
    "--user-data-dir=/tmp/vertice-teste-call",
  ],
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
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}

function finish(code) {
  killGroup(player);
  spawn("pkill", ["-f", "paplay"], { stdio: "ignore" });
  killGroup(host);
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

const listener = spawn(electronBinary, [listenerDir], {
  env: { ...env, VERTICE_URL: url },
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
    result?.tracksRecebidas?.includes("video");
  console.log(
    ok
      ? "\nOK: o segundo participante recebeu o áudio do sistema e a tela."
      : "\nFalhou: o áudio do sistema não chegou ao outro participante.",
  );
  finish(ok ? 0 : 1);
});
