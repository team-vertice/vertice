// Local audio controls and viewing modes, with a real participant in the room: volumes per
// person, microphone gain, deafness and video stage.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { electronArgs } from "./electron-args.mjs";

const require = createRequire(import.meta.url);
const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const port =
  process.env.PORT || String(8300 + Math.floor(Math.random() * 500));
const dataDir = mkdtempSync(join(tmpdir(), "vertice-e2e-controls-"));
const userData = mkdtempSync(join(tmpdir(), "vertice-controls-user-"));
const shotDir = process.env.SHOT_DIR || join(projectRoot, "dist", "capturas");
mkdirSync(shotDir, { recursive: true });

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const host = spawn(
  process.execPath,
  [
    join(projectRoot, "scripts", "launch.mjs"),
    "--no-dev",
    // Own userData: without this, the test would inherit the server configured on the machine.
    `--user-data-dir=${userData}`,
  ],
  {
    cwd: projectRoot,
    env: {
      ...env,
      PORT: port,
      VERTICE_CHAT_DADOS: dataDir,
      VERTICE_TEST_SCRIPT: join(projectRoot, "scripts", "drive-controls.js"),
      VERTICE_SHOT: shotDir,
      VERTICE_SHOT_SIZES: process.env.SHOT_SIZES || "1280x820",
      // The host stays up until the listener finishes its measurement.
      VERTICE_TEST_KEEPALIVE: "1",
    },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  },
);

let output = "";
host.stdout.on("data", (chunk) => {
  output += chunk.toString();
  process.stdout.write(chunk);
});
host.stderr.on("data", (chunk) => (output += chunk.toString()));

// The second client can enter before the host starts transmitting: the listener waits for
// the host's stream inside the page. Waiting for a renderer console line here does not work
// (only errors are forwarded), and waiting for the host to finish makes the listener arrive
// after the host has already given up.
const readyUntil = Date.now() + 120000;
while (
  !output.includes("[vertice] window ready") &&
  !output.includes("RESULT ")
) {
  if (Date.now() > readyUntil) {
    console.error("Failed: the host did not open its window.");
    console.error(output.slice(-3000));
    kill(host);
    process.exit(1);
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
}

const listener = spawn(require("electron"), electronArgs([join(projectRoot, "scripts", "listener")]), {
  env: {
    ...env,
    VERTICE_URL: `http://localhost:${port}`,
    VERTICE_HOLD_MS: "60000",
    VERTICE_SHOT: shotDir,
  },
  detached: true,
  stdio: ["ignore", "pipe", "pipe"],
});
let listenerOutput = "";
listener.stdout.on("data", (chunk) => {
  listenerOutput += chunk.toString();
  process.stdout.write(`[listener] ${chunk}`);
});
listener.stderr.on("data", (chunk) => {
  const text = chunk.toString();
  if (/error|error|LISTENER/i.test(text)) process.stdout.write(`[listener] ${text}`);
});
listener.on("exit", (code) => console.log(`[listener] exited with code ${code}`));

function kill(processo) {
  try {
    process.kill(-processo.pid, "SIGKILL");
  } catch {
    processo.kill("SIGKILL");
  }
}

const limite = setTimeout(() => {
  console.error("Failed: the host did not respond in time.");
  kill(host);
  kill(listener);
  process.exit(1);
}, 180000);

async function esperarPor(get, deadline, oQue) {
  const limite = Date.now() + deadline;
  while (Date.now() < limite) {
    const value = get();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  console.error(`Failed: ${oQue}`);
  return null;
}

const linhaDoAnfitriao = await esperarPor(
  () => output.split("\n").find((item) => item.includes("RESULT ")),
  150000,
  "the host did not finish the checks.",
);
const linhaDoOuvinte = await esperarPor(
  () => listenerOutput.split("\n").find((item) => item.includes("LISTENER ")),
  120000,
  "the listener did not finish the checks.",
);
clearTimeout(limite);
kill(host);
kill(listener);

const r = linhaDoAnfitriao
  ? JSON.parse(linhaDoAnfitriao.split("RESULT ")[1])
  : null;
// Viewers are the ones with video on screen: the modes are checked there.
const ouvinte = linhaDoOuvinte
  ? JSON.parse(linhaDoOuvinte.split("LISTENER ")[1])
  : null;
console.log("\n" + JSON.stringify({ host: r, listener: ouvinte }, null, 2));

const checks = [
    ["participant connected", r?.peerConnected],
    // With SFU there is only a channel for what the person actually produces. The listener
    // speaks and doesn't share, then from him comes voice and that's it — in the old network
    // it arrived an empty transmission channel, created by transceivers.
    ["the speaking voice channel arrives separately",
      JSON.stringify(r?.audioChannels) === JSON.stringify(["stream", "voice"])],
    ["audio panel opens", r?.audioPanelOpened],
    ["microphone gain applied",
      r?.microphoneGain?.at50 > 0 &&
        Math.abs(r.microphoneGain.at150 / r.microphoneGain.at50 - 3) < 0.01],
    ["noise cancellation can be turned off", r?.noiseCancellation === false && r?.noiseInTrack === false],
    ["echo cancellation can be turned off",
      r?.echoCancellation === false && r?.echoInTrack === false],
    ["automatic gain can be turned off",
      r?.automaticGain === false && r?.automaticInTrack === false],
    ["echo cancellation applies again when re-enabled", r?.echoReenabled === true],
    ["master volume applied", r?.masterVolume === 0.5],
    ["headphones silence everything and close the mic",
      r?.deafened?.voicesGain === 0 &&
        r?.deafened?.masterGain > 0 &&
        r?.deafened?.microphoneMuted === true],
    ["leaving deafness restores",
      r?.backFromDeafness?.voicesGain === 1 && r?.backFromDeafness?.microphoneReturned === true],
    ["participant volume panel opens", r?.volumePanelOpened],
    ["stream slider appears when there is sound", r?.streamSliderVisible],
    ["voice volume goes to zero", r?.voiceGain === 0],
    ["stream volume goes to 150%", r?.streamGain === 1.5],
    ["muting a person is remembered", r?.mutedPerson?.voice === 0 && r?.mutedPerson?.persisted === true],
    ["viewers see the stream stage", ouvinte?.hasStream],
    ["stream audio negotiated in stereo",
      ouvinte?.streamAudio?.stereo === true],
    // The fee is applied when sending to SFU; the consumer does not report it back.
    ["stream audio bitrate applied on send",
      r?.sentSoundBitrate === 128000],
    ["received video does not play audio outside the graph",
      ouvinte?.videoWithoutOwnSound === true],
    ["fullscreen and volume buttons on the video",
      ouvinte?.fullscreenButton && ouvinte?.streamVolumeButton],
    ["grid mode shows participants",
      ouvinte?.modes?.grid?.ativo && ouvinte?.modes?.grid?.participantesVisiveis],
    ["highlight mode prioritizes video and shrinks participants",
      ouvinte?.modes?.spotlight?.ativo &&
        ouvinte?.modes?.spotlight?.participantsHeight <
          ouvinte?.modes?.grid?.participantsHeight &&
        ouvinte?.modes?.spotlight?.videoHeight >
          ouvinte?.modes?.spotlight?.participantsHeight],
    ["broadcast-only mode gives more video than highlight",
      ouvinte?.modes?.stream?.videoHeight >=
        ouvinte?.modes?.spotlight?.videoHeight],
    ["chosen quality is applied to the capture",
      r?.quality?.trackHeight <= 720 && Math.round(r?.quality?.trackFps) <= 15],
    ["quality is saved for next time",
      r?.quality?.persistedValue?.altura === 720 && r?.quality?.persistedValue?.fps === 15],
    ["bandwidth limit applied on send", r?.quality?.maxBandwidth === 2000000],
    ["the sharing preview appears", r?.preview?.existe],
    ["the preview starts paused without the app in focus", r?.preview?.pausadaSemFoco],
    ["with the app in focus the preview shows image",
      r?.preview?.comFoco?.hasImage],
    ["the preview never returns its own sound", r?.preview?.comFoco?.semSom],
    ["pausing the preview does not stop sharing",
      r?.preview?.comFoco?.aindaCompartilhando],
    ["broadcast-only mode hides participants",
      ouvinte?.modes?.stream?.ativo &&
        !ouvinte?.modes?.stream?.participantesVisiveis],
  ];

let failures = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "  ok  " : " FAIL"} ${name}`);
  if (!ok) failures += 1;
}
console.log(
  `\n${checks.length - failures}/${checks.length} checks passed.`,
);
spawn("bash", [
  "-c",
  `sleep 2; rm -rf ${JSON.stringify(dataDir)} ${JSON.stringify(userData)}; ` +
    "pactl list short modules | grep -E 'vertice_system|vertice_mix' | cut -f1 | xargs -r -n1 pactl unload-module",
]).on("exit", () => process.exit(failures ? 1 : 0));
