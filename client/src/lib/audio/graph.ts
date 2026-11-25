// Playback graph: a single AudioContext for everything the app plays.
//
// Why only one: the feedback protection meter needs to listen to the SAME
// output that goes to the speakers, and two different contexts don't even
// connect. Additionally, creating a second source for an already remote track
// consumed returns silence in Chromium — so each track has exactly one
// path here.
import { AUDIO } from "@/config";
import type { ChannelType } from "@/types/domain";

interface ParticipantOutput {
  element: HTMLAudioElement;
  gain: GainNode | null;
  source: MediaStreamAudioSourceNode | null;
  type: ChannelType;
  /**
 * Voice only, and volume BEFORE it is on: whoever you muted continues
 *  appearing as speaking — you are the one who chose not to listen.
 */
  meter: AnalyserNode | null;
  samples: Float32Array<ArrayBuffer> | null;
}

let context: AudioContext | null = null;
// master: everything the app plays, at general volume — is the mix-minus reference.
// voices: only the others (voices and transmissions), before the master. Being deafened
// mutes the voices, not the entire app: the "I've gone deafened" warning is still heard.
let master: GainNode | null = null;
let voices: GainNode | null = null;
const outputs = new Map<string, ParticipantOutput>();
// <audio>/<video> chat elements. An element can only have one web Audio
// source created in its lifetime; WeakMap lets you disassemble and reassemble without error.
const chatMedia = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
// Saved separately because the volume can be adjusted before there is a context:
// it is only born when there is real sound to play.
let desiredVolume = 1;
let desiredDeafened = false;
/**
 * deviceId of the output; empty is the system default.
 */
let desiredOutput = "";

/**
 * setSinkId is not yet in all DOM type definitions.
 */
type WithSink = { setSinkId?: (id: string) => Promise<void> };

/**
 * The context comes from the first sound, never from opening the app.
 *
 * The sample rate is locked at creation time, with the device
 * that is active. Creating too soon — before the person gives permission or
 * chooses the phone — locks the app to the wrong device's rate, and everything that
 * passes through here comes out resampled.
 */
export function getContext(): AudioContext | null {
  if (!context) {
    try {
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = Math.min(desiredVolume, AUDIO.maxVolume);
      master.connect(context.destination);
      voices = context.createGain();
      voices.gain.value = desiredDeafened ? 0 : 1;
      voices.connect(master);
      // Inaudible floor (~-180 dBFS) direct at destination, off master so the
      // protection meter does not see it. After 30 s of exact zeros — deafened,
      // or no one talking — Chromium swaps real output for one powered by
      // timer, which loses cycles; the sound of the screen, processed in this context,
      // arrives choppy to whoever is watching.
      const floor = context.createConstantSource();
      floor.offset.value = 1e-9;
      floor.connect(context.destination);
      floor.start();
      if (desiredOutput) void applyOutput(desiredOutput);
    } catch (failure) {
      console.warn("No Web Audio; volumes become limited:", failure);
      context = null;
    }
  }
  if (context?.state === "suspended") void context.resume().catch(() => {});
  return context;
}

export const getMaster = (): GainNode | null => (getContext(), master);
/**
 * Where the voices and transmissions of others come in — what deafness silences.
 */
export const getVoices = (): GainNode | null => (getContext(), voices);

/**
 * What the context is actually using, for diagnosing the interface.
 */
export const contextData = () =>
  context ? { sampleRate: context.sampleRate, state: context.state } : null;

const key = (peerId: string, type: ChannelType): string => `${peerId}:${type}`;

/**
 * Connects a remote track to the graph. The audio element continues to exist even
 * when the sound comes out through Web Audio: Chromium only keeps the remote track flowing
 * if it is attached to one.
 */
export function connectRemoteAudio(
  peerId: string,
  track: MediaStreamTrack,
  type: ChannelType,
  onPlaybackFailure: () => void,
): void {
  const ctx = getContext();
  const stream = new MediaStream([track]);
  let output = outputs.get(key(peerId, type));

  if (!output) {
    const element = document.createElement("audio");
    element.dataset.peer = peerId;
    element.dataset.type = type;
    element.autoplay = true;
    document.body.append(element);
    output = {
      element,
      gain: null,
      source: null,
      type,
      meter: null,
      samples: null,
    };
    outputs.set(key(peerId, type), output);
  }

  output.element.srcObject = stream;
  if (ctx && voices) {
    try {
      output.source?.disconnect();
      output.source = ctx.createMediaStreamSource(stream);
      output.gain ??= ctx.createGain();
      output.source.connect(output.gain).connect(voices);
      if (type === "voice") {
        output.meter ??= ctx.createAnalyser();
        output.meter.fftSize = 1024;
        output.samples ??= new Float32Array(
          new ArrayBuffer(output.meter.fftSize * 4),
        );
        output.source.connect(output.meter);
      }
      output.element.muted = true;
    } catch (failure) {
      console.warn("Playback through the audio element:", failure);
      output.gain = null;
      output.element.muted = false;
      if (desiredOutput)
        void (output.element as WithSink).setSinkId?.(desiredOutput).catch(() => {});
    }
  }
  void output.element.play().catch(onPlaybackFailure);
}

export function applyVolume(
  peerId: string,
  type: ChannelType,
  value: number,
): void {
  const output = outputs.get(key(peerId, type));
  if (!output) return;
  if (output.gain) output.gain.gain.value = value;
  // Without Web Audio the element is no more than 100%.
  else output.element.volume = Math.min(1, value);
}

export function setMasterVolume(value: number, deafened: boolean): void {
  desiredVolume = value;
  desiredDeafened = deafened;
  // Without a context there is still nothing to adjust; the value is saved for when
  // it is born, and so changing the volume does not force creation too early.
  if (!context || !master || !voices) return;
  master.gain.value = Math.min(value, AUDIO.maxVolume);
  voices.gain.value = deafened ? 0 : 1;
  // Without Web Audio, the silence has to be in the element itself.
  for (const output of outputs.values())
    if (!output.gain) output.element.muted = deafened;
}

async function applyOutput(id: string): Promise<boolean> {
  try {
    await (context as WithSink | null)?.setSinkId?.(id);
    // Without Web Audio, each element plays on its own.
    await Promise.all(
      [...outputs.values()]
        .filter((output) => !output.gain)
        .map((output) => (output.element as WithSink).setSinkId?.(id)),
    );
    return true;
  } catch (failure) {
    // The device disappeared (phone unplugged, ID from another machine): the sound cannot
    // simply stop, so it goes back to the system default.
    console.warn("Audio output unavailable; using the default:", failure);
    desiredOutput = "";
    if (id) await applyOutput("");
    return false;
  }
}

/**
 * Where does all the sound from the app go — voices, broadcasts and warnings pass through the
 * same context. Chosen before the context exists, it is valid when it
 * is born. Returns false if the device does not exist and defaulted.
 */
export async function setOutput(id: string): Promise<boolean> {
  desiredOutput = id;
  if (!context) return true;
  return applyOutput(id);
}

/**
 * Audio and video sent via chat enter the same graph as the voices in the room:
 * respect the chosen output, the general volume and the deafness. Before, each player
 * played directly on the default device and could advance without producing sound on the
 * phone that the person had chosen for the Vértice.
 */
export function connectChatMedia(element: HTMLMediaElement): () => void {
  const ctx = getContext();
  const destination = getVoices();
  if (!ctx || !destination) return () => {};
  try {
    let source = chatMedia.get(element);
    if (!source) {
      source = ctx.createMediaElementSource(element);
      chatMedia.set(element, source);
    }
    // When creating MediaElementAudioSourceNode, the browser already redirects the
    // output of the element to the graph. Do not mutate: on some Chromiums `muted`
    // it also mutes the signal entering the node, and the player advances without sound.
    source.connect(destination);
    return () => {
      try {
        source.disconnect(destination);
      } catch {
        /*
 * already disconnected
 */
      }
    };
  } catch (failure) {
    // If the browser rejects the source (element coming from another tree, for
    // example), let it play straight away instead of remaining silent.
    console.warn("Chat media outside the graph:", failure);
    element.muted = false;
    return () => {};
  }
}

export function removeParticipant(peerId: string): void {
  for (const type of ["voice", "stream"] as const) {
    const output = outputs.get(key(peerId, type));
    if (!output) continue;
    output.source?.disconnect();
    output.gain?.disconnect();
    output.meter?.disconnect();
    output.element.srcObject = null;
    output.element.remove();
    outputs.delete(key(peerId, type));
  }
}

/**
 * Level of voice coming from someone, from 0 to 1. Zero when there is no channel.
 */
export function voiceLevelOf(peerId: string): number {
  const output = outputs.get(key(peerId, "voice"));
  if (!output?.meter || !output.samples) return 0;
  output.meter.getFloatTimeDomainData(output.samples);
  let peak = 0;
  for (const value of output.samples) peak = Math.max(peak, Math.abs(value));
  return peak;
}

export const hasStreamChannel = (peerId: string): boolean =>
  outputs.has(key(peerId, "stream"));

export const activeChannels = (): string[] => [...outputs.keys()];

export function releasePlayback(): void {
  if (context?.state === "suspended") void context.resume().catch(() => {});
  for (const output of outputs.values())
    void output.element.play().catch(() => {});
}

/**
 * Only for test routes: the live output map, keyed
 *  `peerId:type`. Nothing in the app reads from here.
 */
export const playbackOutputs = (): ReadonlyMap<string, ParticipantOutput> =>
  outputs;
