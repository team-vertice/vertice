// Audio feedback protection.
//
// When the system capture still includes what the app itself plays (Windows
// prior to process-loopback and Linux without pw-link), mix-minus subtracts our
// signal. The gate is reserved only for the Linux fallback; Windows never lowers the
// mix inteiro.
//
// The meter listens to the app's OUTPUT — exactly the signal that leaks to the
// loopback. Measuring each participant separately doesn't work: a second source
// Web Audio for the same remote track returns silence in Chromium, and the gate
// it stayed open forever.
import { AUDIO } from "@/config";
import { estimarCaminhoDoEco } from "./estimadorDoEco";
import { obterContexto, obterMaster } from "./grafo";

export interface RelatorioDoCancelador {
  confiavel: boolean;
  ganho: number;
  atraso_ms: number;
  reducao_dB: number;
}

interface Estado {
  no: AudioWorkletNode | null;
  /**
 * Where the master comes into protection: it is from it that it needs to be turned off,
 *  Otherwise, the worklet of a finished transmission continues listening to the app.
 */
  entradaDaReferencia: GainNode | null;
  juntador: ChannelMergerNode | null;
  ganho: GainNode | null;
  analisador: AnalyserNode | null;
  buffer: Float32Array<ArrayBuffer> | null;
  relogio: number | null;
  ultimoSom: number;
  relatorio: RelatorioDoCancelador | null;
  ativo: boolean;
}

const estado: Estado = {
  no: null,
  entradaDaReferencia: null,
  juntador: null,
  ganho: null,
  analisador: null,
  buffer: null,
  relogio: null,
  ultimoSom: 0,
  relatorio: null,
  ativo: false,
};

let workletCarregado = false;

export const relatorioDoCancelador = (): RelatorioDoCancelador | null =>
  estado.relatorio;
export const cancelamentoAtivo = (): boolean => estado.ativo;
export const ganhoDoPortao = (): number | null =>
  estado.ganho?.gain.value ?? null;

/**
 * Try the mix-minus; returns null if it doesn't, so the gate can take over on its own.
 */
export async function iniciarCancelamento(
  capturado: MediaStream,
): Promise<MediaStream | null> {
  const contexto = obterContexto();
  const master = obterMaster();
  if (!contexto?.audioWorklet || !master) return null;

  try {
    if (!workletCarregado) {
      await contexto.audioWorklet.addModule("mix-minus.js");
      workletCarregado = true;
    }
    const no = new AudioWorkletNode(contexto, "mix-minus", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 4,
      channelCountMode: "explicit",
      channelInterpretation: "discrete",
    });
    const destination = contexto.createMediaStreamDestination();

    // Channels 0 and 1: what was captured. Channels 2 and 3: what we're playing.
    // Two separate entries were not enough to deliver the reference.
    const juntador = contexto.createChannelMerger(4);
    const separaCaptura = contexto.createChannelSplitter(2);
    const separaReferencia = contexto.createChannelSplitter(2);
    // The master outputs mono when there are only mono voices playing, and the splitter (always
    // "discrete", does not accept anything else) does not spread mono: the right channel
    // came in silence. The reference was half as much — an estimated gain of
    // double — and the subtraction took away twice as much of the echo on the left and nothing on the left.
    // right. A stereo node before each splitter makes the mono become L=R.
    const emEstereo = () =>
      new GainNode(contexto, {
        channelCount: 2,
        channelCountMode: "explicit",
        channelInterpretation: "speakers",
      });
    const capturaEstereo = emEstereo();
    const referenciaEstereo = emEstereo();
    contexto
      .createMediaStreamSource(capturado)
      .connect(capturaEstereo)
      .connect(separaCaptura);
    master.connect(referenciaEstereo).connect(separaReferencia);
    separaCaptura.connect(juntador, 0, 0);
    separaCaptura.connect(juntador, 1, 1);
    separaReferencia.connect(juntador, 0, 2);
    separaReferencia.connect(juntador, 1, 3);
    juntador.connect(no);
    no.connect(destination);

    no.port.onmessage = ({ data }) => {
      // The worklet asks to search for the echo path (FFTs too large for the
      // audio thread) and receives the response through the same port.
      if (data?.tipo === "amostras") {
        const caminho = estimarCaminhoDoEco(
          data.capturado,
          data.referencia,
          contexto.sampleRate,
        );
        no.port.postMessage({
          tipo: "caminho",
          ...(caminho ?? { atraso: 0, ganho: 0, confianca: 0 }),
        });
        return;
      }
      estado.relatorio = data as RelatorioDoCancelador;
    };
    estado.no = no;
    estado.entradaDaReferencia = referenciaEstereo;
    estado.juntador = juntador;
    estado.ativo = true;
    return destination.stream;
  } catch (erro) {
    console.warn("Mix-minus indisponível:", erro);
    return null;
  }
}

/**
 * Gate: last line of defense, over the signal that goes out to others.
 */
export function iniciarPortao(fluxo: MediaStream): MediaStream {
  const contexto = obterContexto();
  const master = obterMaster();
  if (!contexto || !master) return fluxo;

  try {
    estado.ganho = contexto.createGain();
    const destination = contexto.createMediaStreamDestination();
    contexto.createMediaStreamSource(fluxo).connect(estado.ganho).connect(destination);

    estado.analisador = contexto.createAnalyser();
    estado.analisador.fftSize = 512;
    estado.buffer = new Float32Array(
      new ArrayBuffer(estado.analisador.fftSize * 4),
    );
    master.connect(estado.analisador);

    if (estado.relogio) clearInterval(estado.relogio);
    estado.relogio = window.setInterval(atualizarPortao, 90);
    return destination.stream;
  } catch (erro) {
    console.warn("Sem proteção contra eco:", erro);
    encerrarProtecao();
    return fluxo;
  }
}

function atualizarPortao(): void {
  const contexto = obterContexto();
  if (!estado.ganho || !estado.analisador || !estado.buffer || !contexto) return;

  estado.analisador.getFloatTimeDomainData(estado.buffer);
  let pico = 0;
  for (const value of estado.buffer) pico = Math.max(pico, Math.abs(value));

  const emitindo = pico > AUDIO.limiarDeEmissao;
  if (emitindo) estado.ultimoSom = performance.now();
  const segurando = performance.now() - estado.ultimoSom < AUDIO.esperaDoPortao;
  const agindo = emitindo || segurando;

  // Only reduction MEDIDA eliminates the gate.
  //
  // "reliable" just says that the estimator accepted a gain multiple times
  // in a row — not that I took anything away. Trusting him left the
  // gate open with reducao_dB = 0, that is, without any cancellation, and the
  // return came back. What proves that the sound itself came out of the signal is the energy that
  // entered against the one that left.
  const cancelandoBem =
    estado.ativo &&
    Boolean(estado.relatorio?.confiavel) &&
    (estado.relatorio?.reducao_dB ?? 0) >= AUDIO.reducaoQueDispensaOPortao;
  const alvo = agindo && !cancelandoBem ? 0 : 1;
  estado.ganho.gain.setTargetAtTime(
    alvo,
    contexto.currentTime,
    // It closes quickly (the echo doesn't wait) and reopens slowly, for the sound to return
    // not sound like a bump.
    alvo === 0 ? 0.01 : 0.2,
  );
}

export function encerrarProtecao(): void {
  const master = obterMaster();
  if (estado.relogio) clearInterval(estado.relogio);
  estado.relogio = null;
  if (estado.analisador && master) {
    try {
      master.disconnect(estado.analisador);
    } catch {
      /*
 * already disconnected
 */
    }
  }
  if (estado.entradaDaReferencia && master) {
    try {
      master.disconnect(estado.entradaDaReferencia);
    } catch {
      /*
 * already disconnected
 */
    }
  }
  estado.juntador?.disconnect();
  if (estado.no) estado.no.port.onmessage = null;
  estado.no?.disconnect();
  estado.no = null;
  estado.entradaDaReferencia = null;
  estado.juntador = null;
  estado.analisador = null;
  estado.buffer = null;
  estado.ganho = null;
  estado.relatorio = null;
  estado.ativo = false;
}
