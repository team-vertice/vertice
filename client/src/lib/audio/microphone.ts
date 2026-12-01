// Microphone: capture, output gain and sensitivity gate.
//
// The gain is applied after the capture, so moving the control takes effect right away,
// without renegotiating anything. The gate comes after the gain: the level that the meter
// shows is the same one that decides whether to open or close.
import { AUDIO, AUDIO_EXPERIMENT } from "@/config";
import type { NoiseInsert } from "@/lib/noise";
import type {
  MicrophonePreferences,
  NoiseSuppressionMode,
} from "@/types/domain";
import { getContext } from "./graph";

interface Chain {
  gain: GainNode;
  gate: GainNode;
  analyzer: AnalyserNode;
  buffer: Float32Array<ArrayBuffer>;
  destination: MediaStreamAudioDestinationNode;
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
    AUDIO_EXPERIMENT.gainScale
  );
}

let chain: Chain | null = null;
let timer: number | null = null;
let lastSound = 0;
let currentLevel = 0;
let threshold = 0;

export const microphoneLevel = (): number => currentLevel;

export function setSensitivity(value: number): void {
  threshold = value;
  if (chain && value <= 0) chain.gate.gain.value = 1;
}

export function setGain(value: number): void {
  if (chain) chain.gain.gain.value = value;
}

type Capture = (constraints: MediaTrackConstraints) => Promise<MediaStream>;

const browserCapture: Capture = (constraints) =>
  navigator.mediaDevices.getUserMedia({ audio: constraints });

/**
 * Captures the chosen microphone (empty `id` is the system default). If it no
 * longer exists — unplugged, or an id from another machine —, it falls back to the default instead
 * of leaving the person without a microphone; `usedId` says which one was used. Permission denied
 * does not fall back: changing devices does not solve the problem and would hide the reason.
 */
export async function captureDevice(
  capture: Capture,
  preferences: MicrophonePreferences,
  id: string,
): Promise<{ stream: MediaStream; usedId: string }> {
  const base = {
    ...preferences,
    autoGainControl: AUDIO_EXPERIMENT.withoutAutoGain
      ? false
      : preferences.autoGainControl,
    channelCount: 1,
  };
  if (id) {
    try {
      return {
        stream: await capture({ ...base, deviceId: { exact: id } }),
        usedId: id,
      };
    } catch (failure) {
      const name = (failure as { name?: string })?.name;
      if (name !== "OverconstrainedError" && name !== "NotFoundError") throw failure;
      console.warn("Chosen microphone unavailable; using the default:", failure);
    }
  }
  return { stream: await capture(base), usedId: "" };
}

/**
 * Assembles the chain and returns the stream that must be sent to the participants.
 */
export function processMicrophone(
  raw: MediaStream,
  initialGain: number,
  sensitivity: number,
  insert: NoiseInsert | null = null,
): MediaStream {
  const context = getContext();
  threshold = sensitivity;
  if (!context) {
    void insert?.dispose();
    return raw;
  }

  try {
    const source = context.createMediaStreamSource(raw);
    const gain = context.createGain();
    gain.gain.value = initialGain;
    const gate = context.createGain();
    gate.gain.value = sensitivity > 0 ? 0 : 1;
    const analyzer = context.createAnalyser();
    analyzer.fftSize = 1024;
    const destination = context.createMediaStreamDestination();

    if (insert) {
      source.connect(insert.input);
      insert.output.connect(gain);
    } else {
      source.connect(gain);
    }
    gain.connect(analyzer);
    gain.connect(gate).connect(destination);

    chain = {
      gain,
      gate,
      analyzer,
      buffer: new Float32Array(new ArrayBuffer(analyzer.fftSize * 4)),
      destination,
      insert,
    };
    if (timer) clearInterval(timer);
    timer = window.setInterval(updateGate, 60);
    return destination.stream;
  } catch (failure) {
    console.warn("Microphone without gain adjustment:", failure);
    void insert?.dispose();
    chain = null;
    return raw;
  }
}

function updateGate(): void {
  const context = getContext();
  if (!chain || !context) return;
  chain.analyzer.getFloatTimeDomainData(chain.buffer);
  let peak = 0;
  for (const value of chain.buffer) peak = Math.max(peak, Math.abs(value));
  currentLevel = peak;

  if (threshold <= 0) {
    chain.gate.gain.value = 1;
    return;
  }
  if (peak >= threshold) lastSound = performance.now();
  // Open quickly so as not to cut off the beginning of the speech; close slowly so as not to
  // puncture between syllables.
  const open = performance.now() - lastSound < AUDIO.microphoneGateHold;
  chain.gate.gain.setTargetAtTime(
    open ? 1 : 0,
    context.currentTime,
    open ? 0.01 : 0.12,
  );
}

export function closeMicrophone(): void {
  if (timer) clearInterval(timer);
  timer = null;
  const current = chain;
  chain = null;
  currentLevel = 0;
  if (current?.insert) void current.insert.dispose();
}

/**
 * Changes processing (noise, echo, automatic gain). The browser sometimes
 * accepts the change and does not apply it, and a new capture with the old one still open
 * inherits the already configured source — that is why the old one closes first.
 */
export async function applyPreferences(
  current: MediaStream | null,
  preferences: MicrophonePreferences,
  device = "",
): Promise<MediaStream | null> {
  const track = current?.getAudioTracks()[0];
  if (!track) return null;

  try {
    await track.applyConstraints({
      ...preferences,
      autoGainControl: AUDIO_EXPERIMENT.withoutAutoGain
        ? false
        : preferences.autoGainControl,
      channelCount: 1,
    });
    const applied = track.getSettings() as Record<string, unknown>;
    const accepted = Object.entries(preferences).every(
      ([field, value]) => applied[field] === undefined || applied[field] === value,
    );
    if (accepted) return current;
    console.warn("Adjustment not accepted on the track; recapturing the microphone.");
  } catch (failure) {
    console.warn("Recapturing the microphone to change processing:", failure);
  }

  current?.getTracks().forEach((item) => item.stop());
  closeMicrophone();
  // Recapture of the SAME device: without the id, changing processing sent the
  // person back to the default microphone without warning.
  return (await captureDevice(browserCapture, preferences, device)).stream;
}

/**
 * Values applied in the chain, for test scripts to check the effect
 *  of the controls — and not just what the store saved.
 */
export const appliedChain = () => ({
  gain: chain?.gain.gain.value ?? null,
  gate: chain?.gate.gain.value ?? null,
  threshold,
});
