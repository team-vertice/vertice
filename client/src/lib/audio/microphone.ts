// Microphone: capture, output gain and sensitivity gate.
//
// The gain is applied after the capture, so moving the control is worth it right away,
// without renegotiating anything. The gate is after the gain: the level that the meter
// shows is the same as deciding whether to open or close.
import { AUDIO, EXPERIMENTO_AUDIO } from "@/config";
import type { NoiseInsert } from "@/lib/noise";
import type {
  MicrophonePreferences,
  NoiseSuppressionMode,
} from "@/types/domain";
import { getContext } from "./graph";

interface Cadeia {
  ganho: GainNode;
  portao: GainNode;
  analisador: AnalyserNode;
  buffer: Float32Array<ArrayBuffer>;
  destino: MediaStreamAudioDestinationNode;
  insert: NoiseInsert | null;
}

/**
 * Measured attenuation of each suppressor on the reference speech sample
 * (2026-11-06): browser ≈ 0 dB, RNNoise ≈ -5.94 dB. The slider's 100% is the
 * compensation of the selected mode; 200% is twice that compensation.
 */
export const MICROPHONE_COMPENSATION: Record<NoiseSuppressionMode, number> = {
  off: 1,
  web: 1,
  rnnoise: Math.pow(10, 5.94 / 20),
};

export function compensatedGain(
  userGain: number,
  mode: NoiseSuppressionMode,
): number {
  return (
    Math.max(0, Number(userGain) || 0) *
    (MICROPHONE_COMPENSATION[mode] ?? 1) *
    EXPERIMENTO_AUDIO.escalaDeGanho
  );
}

let cadeia: Cadeia | null = null;
let relogio: number | null = null;
let ultimoSom = 0;
let nivelAtual = 0;
let limiar = 0;

export const microphoneLevel = (): number => nivelAtual;

export function setSensitivity(value: number): void {
  limiar = value;
  if (cadeia && value <= 0) cadeia.portao.gain.value = 1;
}

export function setGain(value: number): void {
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
  preferencias: MicrophonePreferences,
  id: string,
): Promise<{ fluxo: MediaStream; idUsado: string }> {
  const base = {
    ...preferencias,
    autoGainControl: EXPERIMENTO_AUDIO.semGanhoAutomatico
      ? false
      : preferencias.autoGainControl,
    channelCount: 1,
  };
  if (id) {
    try {
      return {
        fluxo: await capturar({ ...base, deviceId: { exact: id } }),
        idUsado: id,
      };
    } catch (failure) {
      const name = (failure as { name?: string })?.name;
      if (name !== "OverconstrainedError" && name !== "NotFoundError") throw failure;
      console.warn("Chosen microphone unavailable; using the default:", failure);
    }
  }
  return { fluxo: await capturar(base), idUsado: "" };
}

/**
 * Assembles the chain and returns the stream that must be sent to the participants.
 */
export function processMicrophone(
  bruto: MediaStream,
  ganhoInicial: number,
  sensibilidade: number,
  insert: NoiseInsert | null = null,
): MediaStream {
  const contexto = getContext();
  limiar = sensibilidade;
  if (!contexto) {
    void insert?.dispose();
    return bruto;
  }

  try {
    const fonte = contexto.createMediaStreamSource(bruto);
    const ganho = contexto.createGain();
    ganho.gain.value = ganhoInicial;
    const portao = contexto.createGain();
    portao.gain.value = sensibilidade > 0 ? 0 : 1;
    const analisador = contexto.createAnalyser();
    analisador.fftSize = 1024;
    const destination = contexto.createMediaStreamDestination();

    if (insert) {
      fonte.connect(insert.input);
      insert.output.connect(ganho);
    } else {
      fonte.connect(ganho);
    }
    ganho.connect(analisador);
    ganho.connect(portao).connect(destination);

    cadeia = {
      ganho,
      portao,
      analisador,
      buffer: new Float32Array(new ArrayBuffer(analisador.fftSize * 4)),
      destino: destination,
      insert,
    };
    if (relogio) clearInterval(relogio);
    relogio = window.setInterval(atualizarPortao, 60);
    return destination.stream;
  } catch (failure) {
    console.warn("Microfone sem ajuste de ganho:", failure);
    void insert?.dispose();
    cadeia = null;
    return bruto;
  }
}

function atualizarPortao(): void {
  const contexto = getContext();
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

export function closeMicrophone(): void {
  if (relogio) clearInterval(relogio);
  relogio = null;
  const atual = cadeia;
  cadeia = null;
  nivelAtual = 0;
  if (atual?.insert) void atual.insert.dispose();
}

/**
 * Changes processing (noise, echo, automatic gain). The browser sometimes
 * accepts the change and does not apply it, and a new capture with the old one still open
 * inherits the already configured source — that's why the old one closes first.
 */
export async function aplicarPreferencias(
  atual: MediaStream | null,
  preferencias: MicrophonePreferences,
  device = "",
): Promise<MediaStream | null> {
  const track = atual?.getAudioTracks()[0];
  if (!track) return null;

  try {
    await track.applyConstraints({
      ...preferencias,
      autoGainControl: EXPERIMENTO_AUDIO.semGanhoAutomatico
        ? false
        : preferencias.autoGainControl,
      channelCount: 1,
    });
    const aplicado = track.getSettings() as Record<string, unknown>;
    const valeu = Object.entries(preferencias).every(
      ([campo, value]) =>
        aplicado[campo] === undefined || aplicado[campo] === value,
    );
    if (valeu) return atual;
    console.warn("Adjustment not accepted on the track; recapturing the microphone.");
  } catch (failure) {
    console.warn("Recapturing the microphone to change processing:", failure);
  }

  atual?.getTracks().forEach((item) => item.stop());
  closeMicrophone();
  // Recapture of the SAME device: without the id, changing processing sent the
  // person back to the default microphone without warning.
  return (await capturarDispositivo(capturaDoNavegador, preferencias, device))
    .fluxo;
}

/**
 * Values applied in the chain, for test scripts to check the effect
 *  of the controls — and not just what the store saved.
 */
export const appliedChain = () => ({
  ganho: cadeia?.ganho.gain.value ?? null,
  portao: cadeia?.portao.gain.value ?? null,
  limiar,
});
