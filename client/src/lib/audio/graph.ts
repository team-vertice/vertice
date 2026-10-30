// Playback graph: a single AudioContext for everything the app plays.
//
// Why only one: the feedback protection meter needs to listen to MESMA
// output that goes to the speakers, and we from different contexts don't even
// connect. Additionally, creating a second source for an already remote track
// consumed returns silence in Chromium — so each track has exactly one
// way here.
import { AUDIO } from "@/config";
import type { ChannelType } from "@/types/domain";

interface SaidaDeParticipante {
  elemento: HTMLAudioElement;
  ganho: GainNode | null;
  fonte: MediaStreamAudioSourceNode | null;
  tipo: ChannelType;
  /**
 * Voice only, and volume BEFORE it is on: whoever you muted continues
 *  appearing as speaking — you are the one who chose not to listen.
 */
  medidor: AnalyserNode | null;
  amostras: Float32Array<ArrayBuffer> | null;
}

let contexto: AudioContext | null = null;
// master: everything the app plays, at general volume — is the mix-minus reference.
// voices: only the others (voices and transmissions), before the master. Go deafened
// mute the voices, not the entire app: the "I've gone deafened" warning is still heard.
let master: GainNode | null = null;
let vozes: GainNode | null = null;
const saidas = new Map<string, SaidaDeParticipante>();
// <audio>/<video> chat elements. An element can only have one web font
// Audio created in life; WeakMap lets you disassemble and reassemble without error.
const midiasDoChat = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
// Saved separately because the volume can be adjusted before there is context:
// it is only born when there is real sound to play.
let volumeDesejado = 1;
let surdoDesejado = false;
/**
 * deviceId of the output; empty is the system default.
 */
let saidaDesejada = "";

/**
 * setSinkId is not yet in all type definitions of DOM.
 */
type ComSaida = { setSinkId?: (id: string) => Promise<void> };

/**
 * The context comes from the first sound, never from opening the app.
 *
 * The sample rate is locked at creation time, with the device
 * that is active. Creating too soon — before the person gives permission or
 * choose the phone — locks the app to the wrong device's rate, and everything that
 * passes through here and comes out resampled.
 */
export function obterContexto(): AudioContext | null {
  if (!contexto) {
    try {
      contexto = new AudioContext();
      master = contexto.createGain();
      master.gain.value = Math.min(volumeDesejado, AUDIO.volumeMaximo);
      master.connect(contexto.destination);
      vozes = contexto.createGain();
      vozes.gain.value = surdoDesejado ? 0 : 1;
      vozes.connect(master);
      // Inaudible floor (~-180 dBFS) direct at destination, off master to
      // protection meter does not see it. After 30 s of exact zeros — deafened,
      // or no one talking — Chromium swaps real output for one powered by
      // timer, which loses cycles; the sound of the screen, processed in this context,
      // chega picotado a quem assiste.
      const piso = contexto.createConstantSource();
      piso.offset.value = 1e-9;
      piso.connect(contexto.destination);
      piso.start();
      if (saidaDesejada) void aplicarSaida(saidaDesejada);
    } catch (erro) {
      console.warn("Sem Web Audio; volumes ficam limitados:", erro);
      contexto = null;
    }
  }
  if (contexto?.state === "suspended") void contexto.resume().catch(() => {});
  return contexto;
}

export const obterMaster = (): GainNode | null => (obterContexto(), master);
/**
 * Where the voices and transmissions of others come in — what deafness silences.
 */
export const obterVozes = (): GainNode | null => (obterContexto(), vozes);

/**
 * What the context is actually using, for diagnosing the interface.
 */
export const dadosDoContexto = () =>
  contexto
    ? { taxa: contexto.sampleRate, estado: contexto.state }
    : null;

const chave = (peerId: string, tipo: ChannelType): string => `${peerId}:${tipo}`;

/**
 * Connects a remote track to the graph. The audio element continues to exist even
 * when the sound comes out through Web Audio: Chromium only keeps the remote track flowing
 * if it is attached to one.
 */
export function conectarAudioRemoto(
  peerId: string,
  track: MediaStreamTrack,
  tipo: ChannelType,
  aoFalharReproducao: () => void,
): void {
  const ctx = obterContexto();
  const stream = new MediaStream([track]);
  let output = saidas.get(chave(peerId, tipo));

  if (!output) {
    const element = document.createElement("audio");
    element.dataset.peer = peerId;
    element.dataset.tipo = tipo;
    element.autoplay = true;
    document.body.append(element);
    output = {
      elemento: element,
      ganho: null,
      fonte: null,
      tipo,
      medidor: null,
      amostras: null,
    };
    saidas.set(chave(peerId, tipo), output);
  }

  output.elemento.srcObject = stream;
  if (ctx && vozes) {
    try {
      output.fonte?.disconnect();
      output.fonte = ctx.createMediaStreamSource(stream);
      output.ganho ??= ctx.createGain();
      output.fonte.connect(output.ganho).connect(vozes);
      if (tipo === "voz") {
        output.medidor ??= ctx.createAnalyser();
        output.medidor.fftSize = 1024;
        output.amostras ??= new Float32Array(
          new ArrayBuffer(output.medidor.fftSize * 4),
        );
        output.fonte.connect(output.medidor);
      }
      output.elemento.muted = true;
    } catch (erro) {
      console.warn("Playback through the audio element:", erro);
      output.ganho = null;
      output.elemento.muted = false;
      if (saidaDesejada)
        void (output.elemento as ComSaida).setSinkId?.(saidaDesejada).catch(() => {});
    }
  }
  void output.elemento.play().catch(aoFalharReproducao);
}

export function aplicarVolume(
  peerId: string,
  tipo: ChannelType,
  value: number,
): void {
  const output = saidas.get(chave(peerId, tipo));
  if (!output) return;
  if (output.ganho) output.ganho.gain.value = value;
  // Without Web Audio the element is no more than 100%.
  else output.elemento.volume = Math.min(1, value);
}

export function definirVolumeGeral(value: number, deafened: boolean): void {
  volumeDesejado = value;
  surdoDesejado = deafened;
  // Without context there is still nothing to adjust; the value is saved for when
  // it is born, and so changing the volume does not force creation too early.
  if (!contexto || !master || !vozes) return;
  master.gain.value = Math.min(value, AUDIO.volumeMaximo);
  vozes.gain.value = deafened ? 0 : 1;
  // Without Web Audio, the silence has to be in the element itself.
  for (const output of saidas.values())
    if (!output.ganho) output.elemento.muted = deafened;
}

async function aplicarSaida(id: string): Promise<boolean> {
  try {
    await (contexto as ComSaida | null)?.setSinkId?.(id);
    // Without Web Audio, each element plays on its own.
    await Promise.all(
      [...saidas.values()]
        .filter((output) => !output.ganho)
        .map((output) => (output.elemento as ComSaida).setSinkId?.(id)),
    );
    return true;
  } catch (erro) {
    // The device disappeared (phone unplugged, ID from another machine): the sound is not
    // it can simply stop, then it goes back to the system default.
    console.warn("Audio output unavailable; using the default:", erro);
    saidaDesejada = "";
    if (id) await aplicarSaida("");
    return false;
  }
}

/**
 * Where does all the sound from the app go — voices, broadcasts and warnings pass through the
 * same context. Chosen before the context exists, it is valid when it
 * be born. Returns false if the device does not exist and defaulted.
 */
export async function definirSaida(id: string): Promise<boolean> {
  saidaDesejada = id;
  if (!contexto) return true;
  return aplicarSaida(id);
}

/**
 * Audio and video sent via chat enter the same graph as the voices in the room:
 * respect the chosen output, the general volume and the deafness. Before each player
 * played directly on the default device and could advance without producing sound on the
 * phone that the person had chosen for the Vértice.
 */
export function conectarMidiaDoChat(element: HTMLMediaElement): () => void {
  const ctx = obterContexto();
  const destination = obterVozes();
  if (!ctx || !destination) return () => {};
  try {
    let fonte = midiasDoChat.get(element);
    if (!fonte) {
      fonte = ctx.createMediaElementSource(element);
      midiasDoChat.set(element, fonte);
    }
    // When creating MediaElementAudioSourceNode, the browser already redirects the
    // output of the element to the graph. Do not mutate: on some Chromiums `muted`
    // it also mutes the signal entering the node, and the player advances without sound.
    fonte.connect(destination);
    return () => {
      try {
        fonte.disconnect(destination);
      } catch {
        /*
 * already disconnected
 */
      }
    };
  } catch (erro) {
    // If the browser rejects the source (element coming from another tree, for
    // example), lets it play straight away instead of remaining silent.
    console.warn("Chat media outside the graph:", erro);
    element.muted = false;
    return () => {};
  }
}

export function removerParticipante(peerId: string): void {
  for (const tipo of ["voz", "transmissao"] as const) {
    const output = saidas.get(chave(peerId, tipo));
    if (!output) continue;
    output.fonte?.disconnect();
    output.ganho?.disconnect();
    output.medidor?.disconnect();
    output.elemento.srcObject = null;
    output.elemento.remove();
    saidas.delete(chave(peerId, tipo));
  }
}

/**
 * Level of voice coming from someone, from 0 to 1. Zero when there is no channel.
 */
export function nivelDaVozDe(peerId: string): number {
  const output = saidas.get(chave(peerId, "voz"));
  if (!output?.medidor || !output.amostras) return 0;
  output.medidor.getFloatTimeDomainData(output.amostras);
  let pico = 0;
  for (const value of output.amostras) pico = Math.max(pico, Math.abs(value));
  return pico;
}

export const temCanalDeTransmissao = (peerId: string): boolean =>
  saidas.has(chave(peerId, "transmissao"));

export const canaisAtivos = (): string[] => [...saidas.keys()];

export function liberarReproducao(): void {
  if (contexto?.state === "suspended") void contexto.resume().catch(() => {});
  for (const output of saidas.values())
    void output.elemento.play().catch(() => {});
}

/**
 * Only for test routes: the live exit map, keyed
 *  `peerId:tipo`. Nothing in the app reads from here.
 */
export const saidasDeReproducao = (): ReadonlyMap<string, SaidaDeParticipante> =>
  saidas;
