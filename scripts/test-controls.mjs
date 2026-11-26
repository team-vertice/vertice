// Local audio controls and viewing modes, with a real participant in the room: volumes per
// person, microphone gain, deafness and video stage.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { electronArgs } from "./electron-args.mjs";

const require = createRequire(import.meta.url);
const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const port = process.env.PORT || "8125";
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
    "--user-data-dir=/tmp/vertice-teste-controls",
  ],
  {
    cwd: projectRoot,
    env: {
      ...env,
      PORT: port,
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

// The second client only enters when the host is already transmitting: enter Before, I would
// make the measurement take the track that still changes.
const pronto = Date.now() + 120000;
while (!output.includes("captura entregue")) {
  if (Date.now() > pronto) {
    console.error("Failed: the host did not start streaming.");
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
let saidaDoOuvinte = "";
listener.stdout.on("data", (chunk) => {
  saidaDoOuvinte += chunk.toString();
  process.stdout.write(`[ouvinte] ${chunk}`);
});
listener.stderr.on("data", (chunk) => {
  const text = chunk.toString();
  if (/error|erro|LISTENER/i.test(text)) process.stdout.write(`[ouvinte] ${text}`);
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
  () => output.split("\n").find((item) => item.includes("RESULTADO ")),
  150000,
  "the host did not finish the checks.",
);
const linhaDoOuvinte = await esperarPor(
  () => saidaDoOuvinte.split("\n").find((item) => item.includes("LISTENER ")),
  120000,
  "the listener did not finish the checks.",
);
clearTimeout(limite);
kill(host);
kill(listener);

const r = linhaDoAnfitriao
  ? JSON.parse(linhaDoAnfitriao.split("RESULTADO ")[1])
  : null;
// Viewers are the ones with video on screen: the modes are checked there.
const ouvinte = linhaDoOuvinte
  ? JSON.parse(linhaDoOuvinte.split("LISTENER ")[1])
  : null;
console.log("\n" + JSON.stringify({ anfitriao: r, ouvinte }, null, 2));

const checks = [
    ["participante conectado", r?.peerConectado],
    // With SFU there is only a channel for what the person actually produces. The listener
    // speaks and doesn't share, then from him comes voice and that's it — in the old network
    // it arrived an empty transmission channel, created by transceivers.
    ["o canal de voz de quem fala chega separado",
      JSON.stringify(r?.canaisDeAudio) === JSON.stringify(["transmissao", "voz"])],
    ["audio panel opens", r?.painelDeAudioAbriu],
    ["ganho do microfone aplicado", r?.ganhoDoMicrofone === 1.5],
    ["noise cancellation can be turned off", r?.cancelamentoDeRuido === false && r?.ruidoNaTrack === false],
    ["echo cancellation can be turned off",
      r?.cancelamentoDeEco === false && r?.ecoNaTrack === false],
    ["automatic gain can be turned off",
      r?.ganhoAutomatico === false && r?.automaticoNaTrack === false],
    ["echo cancellation applies again when re-enabled", r?.ecoReligado === true],
    ["volume geral aplicado", r?.volumeGeral === 0.5],
    ["fone silencia tudo e fecha o mic",
      r?.surdo?.ganhoDasVozes === 0 &&
        r?.surdo?.ganhoGeral > 0 &&
        r?.surdo?.microfoneMudo === true],
    ["sair da surdez restaura",
      r?.voltouDaSurdez?.ganhoDasVozes === 1 && r?.voltouDaSurdez?.microfoneVoltou === true],
    ["participant volume panel opens", r?.painelDeVolumeAbriu],
    ["stream slider appears when there is sound", r?.sliderDeTransmissaoVisivel],
    ["voice volume goes to zero", r?.ganhoDaVoz === 0],
    ["stream volume goes to 150%", r?.ganhoDaTransmissao === 1.5],
    ["muting a person is remembered", r?.silenciado?.voz === 0 && r?.silenciado?.persistido === true],
    ["viewers see the stream stage", ouvinte?.temTransmissao],
    ["stream audio negotiated in stereo",
      ouvinte?.audioDaTransmissao?.estereo === true],
    // The fee is applied when sending to SFU; the consumer does not report it back.
    ["stream audio bitrate applied on send",
      r?.taxaEnviadaDoSom === 128000],
    ["received video does not play audio outside the graph",
      ouvinte?.videoSemSomProprio === true],
    ["fullscreen and volume buttons on the video",
      ouvinte?.botaoTelaCheia && ouvinte?.botaoVolumeDaTransmissao],
    ["modo grade mostra participantes",
      ouvinte?.modos?.grade?.ativo && ouvinte?.modos?.grade?.participantesVisiveis],
    ["highlight mode prioritizes video and shrinks participants",
      ouvinte?.modos?.destaque?.ativo &&
        ouvinte?.modos?.destaque?.alturaDosParticipantes <
          ouvinte?.modos?.grade?.alturaDosParticipantes &&
        ouvinte?.modos?.destaque?.alturaDoVideo >
          ouvinte?.modos?.destaque?.alturaDosParticipantes],
    ["broadcast-only mode gives more video than highlight",
      ouvinte?.modos?.transmissao?.alturaDoVideo >=
        ouvinte?.modos?.destaque?.alturaDoVideo],
    ["chosen quality is applied to the capture",
      r?.qualidade?.alturaDaTrack <= 720 && Math.round(r?.qualidade?.fpsDaTrack) <= 15],
    ["quality is saved for next time",
      r?.qualidade?.persistida?.altura === 720 && r?.qualidade?.persistida?.fps === 15],
    ["bandwidth limit applied on send", r?.qualidade?.bandaMaxima === 2000000],
    ["the sharing preview appears", r?.previa?.existe],
    ["the preview starts paused without the app in focus", r?.previa?.pausadaSemFoco],
    ["with the app in focus the preview shows image",
      r?.previa?.comFoco?.temImagem],
    ["the preview never returns its own sound", r?.previa?.comFoco?.semSom],
    ["pausing the preview does not stop sharing",
      r?.previa?.comFoco?.aindaCompartilhando],
    ["broadcast-only mode hides participants",
      ouvinte?.modos?.transmissao?.ativo &&
        !ouvinte?.modos?.transmissao?.participantesVisiveis],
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
  "sleep 2; pactl list short modules | grep -E 'vertice_system|vertice_mix' | cut -f1 | xargs -r -n1 pactl unload-module",
]).on("exit", () => process.exit(failures ? 1 : 0));
