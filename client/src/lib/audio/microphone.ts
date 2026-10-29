// Microphone: capture, output gain and sensitivity gate.
//
// The gain is applied after the capture, so moving the control is worth it right away,
// without renegotiating anything. The gate is after the gain: the level that the meter
// shows is the same as deciding whether to open or close.
import { AUDIO } from "@/config";
import type { PreferenciasDoMicrofone } from "@/types/domain";
import { obterContexto } from "./graph";

interface Cadeia {
  ganho: GainNode;
  portao: GainNode;
  analisador: AnalyserNode;
  buffer: Float32Array<ArrayBuffer>;
  destino: MediaStreamAudioDestinationNode;
}

let cadeia: Cadeia | null = null;
let relogio: number | null = null;
let ultimoSom = 0;
let nivelAtual = 0;
let limiar = 0;

export const nivelDoMicrofone = (): number => nivelAtual;

export function definirSensibilidade(value: number): void {
  limiar = value;
  if (cadeia && value <= 0) cadeia.portao.gain.value = 1;
}

export function definirGanho(value: number): void {
  if (cadeia) cadeia.ganho.gain.value = value;
}

type Captura = (restricoes: MediaTrackConstraints) => Promise<MediaStream>;

const capturaDoNavegador: Captura = (restricoes) =>
  navigator.mediaDevices.getUserMedia({ audio: restricoes });

/**
 * Captures the chosen microphone (empty `id` is the system default). If he doesn't
 * there is more — unplugged, or id from another machine —, it falls to the default instead
 * leaving the person without a microphone; `idUsado` says which one was worth it. Permission denied
 * it doesn't fall: changing devices doesn't solve the problem and would hide the reason.
 */
export async function capturarDispositivo(
  capturar: Captura,
  preferencias: PreferenciasDoMicrofone,
  id: string,
): Promise<{ fluxo: MediaStream; idUsado: string }> {
  const base = { ...preferencias, channelCount: 1 };
  if (id) {
    try {
      return {
        fluxo: await capturar({ ...base, deviceId: { exact: id } }),
        idUsado: id,
      };
    } catch (erro) {
      const name = (erro as { name?: string })?.name;
      if (name !== "OverconstrainedError" && name !== "NotFoundError") throw erro;
      console.warn("Chosen microphone unavailable; using the default:", erro);
    }
  }
  return { fluxo: await capturar(base), idUsado: "" };
}

/**
 * Assembles the chain and returns the stream that must be sent to the participants.
 */
export function processar(
  bruto: MediaStream,
  ganhoInicial: number,
  sensibilidade: number,
): MediaStream {
  const contexto = obterContexto();
  limiar = sensibilidade;
  if (!contexto) return bruto;

  try {
    const fonte = contexto.createMediaStreamSource(bruto);
    const ganho = contexto.createGain();
    ganho.gain.value = ganhoInicial;
    const portao = contexto.createGain();
    portao.gain.value = sensibilidade > 0 ? 0 : 1;
    const analisador = contexto.createAnalyser();
    analisador.fftSize = 1024;
    const destination = contexto.createMediaStreamDestination();

    fonte.connect(ganho);
    ganho.connect(analisador);
    ganho.connect(portao).connect(destination);

    cadeia = {
      ganho,
      portao,
      analisador,
      buffer: new Float32Array(new ArrayBuffer(analisador.fftSize * 4)),
      destino: destination,
    };
    if (relogio) clearInterval(relogio);
    relogio = window.setInterval(atualizarPortao, 60);
    return destination.stream;
  } catch (erro) {
    console.warn("Microfone sem ajuste de ganho:", erro);
    cadeia = null;
    return bruto;
  }
}

function atualizarPortao(): void {
  const contexto = obterContexto();
  if (!cadeia || !contexto) return;
  cadeia.analisador.getFloatTimeDomainData(cadeia.buffer);
  let pico = 0;
  for (const value of cadeia.buffer) pico = Math.max(pico, Math.abs(value));
  nivelAtual = pico;

  if (limiar <= 0) {
    cadeia.portao.gain.value = 1;
    return;
  }
  if (pico >= limiar) ultimoSom = performance.now();
  // Open quickly so as not to cut off the beginning of the speech; closes slowly so as not to
  // puncture between syllables.
  const aberto =
    performance.now() - ultimoSom < AUDIO.esperaDoPortaoDoMicrofone;
  cadeia.portao.gain.setTargetAtTime(
    aberto ? 1 : 0,
    contexto.currentTime,
    aberto ? 0.01 : 0.12,
  );
}

export function encerrar(): void {
  if (relogio) clearInterval(relogio);
  relogio = null;
  cadeia = null;
  nivelAtual = 0;
}

/**
 * Changes processing (noise, echo, automatic gain). The browser sometimes
 * accepts the change and does not apply it, and a new capture with the old one still open
 * inherits the already configured source — that's why the old one closes first.
 */
export async function aplicarPreferencias(
  atual: MediaStream | null,
  preferencias: PreferenciasDoMicrofone,
  dispositivo = "",
): Promise<MediaStream | null> {
  const track = atual?.getAudioTracks()[0];
  if (!track) return null;

  try {
    await track.applyConstraints({ ...preferencias, channelCount: 1 });
    const aplicado = track.getSettings() as Record<string, unknown>;
    const valeu = Object.entries(preferencias).every(
      ([campo, valor]) =>
        aplicado[campo] === undefined || aplicado[campo] === valor,
    );
    if (valeu) return atual;
    console.warn("Adjustment not accepted on the track; recapturing the microphone.");
  } catch (erro) {
    console.warn("Recapturing the microphone to change processing:", erro);
  }

  atual?.getTracks().forEach((item) => item.stop());
  encerrar();
  // Recapture of the MESMO device: without the id, the processing change led to
  // person back to the default microphone without warning.
  return (await capturarDispositivo(capturaDoNavegador, preferencias, dispositivo))
    .fluxo;
}

/**
 * Values applied in the chain, for test scripts to check the effect
 *  of the controls — and not just what the store saved.
 */
export const cadeiaAplicada = () => ({
  ganho: cadeia?.ganho.gain.value ?? null,
  portao: cadeia?.portao.gain.value ?? null,
  limiar,
});
