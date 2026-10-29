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

let saida = "";
host.stdout.on("data", (chunk) => {
  saida += chunk.toString();
  process.stdout.write(chunk);
});
host.stderr.on("data", (chunk) => (saida += chunk.toString()));

// The second client only enters when the host is already transmitting: enter Before, I would
// make the measurement take the track that still changes.
const pronto = Date.now() + 120000;
while (!saida.includes("captura entregue")) {
  if (Date.now() > pronto) {
    console.error("Falhou: o anfitrião não começou a transmitir.");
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
listener.on("exit", (code) => console.log(`[ouvinte] saiu com código ${code}`));

function matar(processo) {
  try {
    process.kill(-processo.pid, "SIGKILL");
  } catch {
    processo.kill("SIGKILL");
  }
}

const limite = setTimeout(() => {
  console.error("Falhou: o anfitrião não respondeu a tempo.");
  matar(host);
  matar(listener);
  process.exit(1);
}, 180000);

async function esperarPor(get, prazo, oQue) {
  const limite = Date.now() + prazo;
  while (Date.now() < limite) {
    const value = get();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  console.error(`Falhou: ${oQue}`);
  return null;
}

const linhaDoAnfitriao = await esperarPor(
  () => saida.split("\n").find((item) => item.includes("RESULTADO ")),
  150000,
  "o anfitrião não terminou as verificações.",
);
const linhaDoOuvinte = await esperarPor(
  () => saidaDoOuvinte.split("\n").find((item) => item.includes("LISTENER ")),
  120000,
  "o ouvinte não terminou as verificações.",
);
clearTimeout(limite);
matar(host);
matar(listener);

const r = linhaDoAnfitriao
  ? JSON.parse(linhaDoAnfitriao.split("RESULTADO ")[1])
  : null;
// Viewers are the ones with video on screen: the modes are checked there.
const ouvinte = linhaDoOuvinte
  ? JSON.parse(linhaDoOuvinte.split("LISTENER ")[1])
  : null;
console.log("\n" + JSON.stringify({ anfitriao: r, ouvinte }, null, 2));

const checagens = [
    ["participante conectado", r?.peerConectado],
    // With SFU there is only a channel for what the person actually produces. The listener
    // speaks and doesn't share, then from him comes voice and that's it — in the old network
    // it arrived an empty transmission channel, created by transceivers.
    ["o canal de voz de quem fala chega separado",
      JSON.stringify(r?.canaisDeAudio) === JSON.stringify(["transmissao", "voz"])],
    ["painel de áudio abre", r?.painelDeAudioAbriu],
    ["ganho do microfone aplicado", r?.ganhoDoMicrofone === 1.5],
    ["cancelamento de ruído desligável", r?.cancelamentoDeRuido === false && r?.ruidoNaTrack === false],
    ["cancelamento de eco desligável",
      r?.cancelamentoDeEco === false && r?.ecoNaTrack === false],
    ["ganho automático desligável",
      r?.ganhoAutomatico === false && r?.automaticoNaTrack === false],
    ["cancelamento de eco volta a valer quando religado", r?.ecoReligado === true],
    ["volume geral aplicado", r?.volumeGeral === 0.5],
    ["fone silencia tudo e fecha o mic",
      r?.surdo?.ganhoDasVozes === 0 &&
        r?.surdo?.ganhoGeral > 0 &&
        r?.surdo?.microfoneMudo === true],
    ["sair da surdez restaura",
      r?.voltouDaSurdez?.ganhoDasVozes === 1 && r?.voltouDaSurdez?.microfoneVoltou === true],
    ["painel de volume do participante abre", r?.painelDeVolumeAbriu],
    ["slider de transmissão aparece quando há som", r?.sliderDeTransmissaoVisivel],
    ["volume da voz vai a zero", r?.ganhoDaVoz === 0],
    ["volume da transmissão vai a 150%", r?.ganhoDaTransmissao === 1.5],
    ["silenciar pessoa é lembrado", r?.silenciado?.voz === 0 && r?.silenciado?.persistido === true],
    ["quem assiste vê o palco de transmissão", ouvinte?.temTransmissao],
    ["som da transmissão negociado em estéreo",
      ouvinte?.audioDaTransmissao?.estereo === true],
    // The fee is applied when sending to SFU; the consumer does not report it back.
    ["taxa do som da transmissão aplicada no envio",
      r?.taxaEnviadaDoSom === 128000],
    ["o vídeo recebido não toca o áudio por fora do grafo",
      ouvinte?.videoSemSomProprio === true],
    ["botões de tela cheia e volume no vídeo",
      ouvinte?.botaoTelaCheia && ouvinte?.botaoVolumeDaTransmissao],
    ["modo grade mostra participantes",
      ouvinte?.modos?.grade?.ativo && ouvinte?.modos?.grade?.participantesVisiveis],
    ["modo destaque prioriza o vídeo e encolhe os participantes",
      ouvinte?.modos?.destaque?.ativo &&
        ouvinte?.modos?.destaque?.alturaDosParticipantes <
          ouvinte?.modos?.grade?.alturaDosParticipantes &&
        ouvinte?.modos?.destaque?.alturaDoVideo >
          ouvinte?.modos?.destaque?.alturaDosParticipantes],
    ["modo só transmissão dá mais vídeo que o destaque",
      ouvinte?.modos?.transmissao?.alturaDoVideo >=
        ouvinte?.modos?.destaque?.alturaDoVideo],
    ["qualidade escolhida é aplicada à captura",
      r?.qualidade?.alturaDaTrack <= 720 && Math.round(r?.qualidade?.fpsDaTrack) <= 15],
    ["qualidade fica guardada para a próxima vez",
      r?.qualidade?.persistida?.altura === 720 && r?.qualidade?.persistida?.fps === 15],
    ["limite de banda aplicado ao envio", r?.qualidade?.bandaMaxima === 2000000],
    ["a prévia do próprio compartilhamento aparece", r?.previa?.existe],
    ["a prévia nasce pausada sem o app em foco", r?.previa?.pausadaSemFoco],
    ["com o app em foco a prévia mostra imagem",
      r?.previa?.comFoco?.temImagem],
    ["a prévia nunca devolve o próprio som", r?.previa?.comFoco?.semSom],
    ["pausar a prévia não interrompe o compartilhamento",
      r?.previa?.comFoco?.aindaCompartilhando],
    ["modo só transmissão esconde participantes",
      ouvinte?.modos?.transmissao?.ativo &&
        !ouvinte?.modos?.transmissao?.participantesVisiveis],
  ];

let falhas = 0;
for (const [nome, ok] of checagens) {
  console.log(`${ok ? "  ok  " : " FALHA"} ${nome}`);
  if (!ok) falhas += 1;
}
console.log(
  `\n${checagens.length - falhas}/${checagens.length} verificações passaram.`,
);
spawn("bash", [
  "-c",
  "sleep 2; pactl list short modules | grep -E 'vertice_system|vertice_mix' | cut -f1 | xargs -r -n1 pactl unload-module",
]).on("exit", () => process.exit(falhas ? 1 : 0));
