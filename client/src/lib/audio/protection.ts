// Audio feedback protection.
//
// When the system capture still includes what the app itself plays (Windows
// before process-loopback and Linux without pw-link), mix-minus subtracts our
// signal. The gate is reserved only for the Linux fallback; Windows never lowers the
// whole mix.
//
// The meter listens to the app's OUTPUT — exactly the signal that leaks to the
// loopback. Measuring each participant separately doesn't work: a second source
// Web Audio for the same remote track returns silence in Chromium, and the gate
// stays open forever.
import { AUDIO } from "@/config";
import { estimateEchoPath } from "./echoEstimator";
import { getContext, getMaster } from "./graph";

export interface CancellerReport {
  confiavel: boolean;
  ganho: number;
  atraso_ms: number;
  reducao_dB: number;
}

interface State {
  node: AudioWorkletNode | null;
  /**
 * Where the master comes into protection: it is from it that it needs to be turned off,
 *  Otherwise, the worklet of a finished transmission continues listening to the app.
 */
  referenceInput: GainNode | null;
  merger: ChannelMergerNode | null;
  gain: GainNode | null;
  analyzer: AnalyserNode | null;
  buffer: Float32Array<ArrayBuffer> | null;
  timer: number | null;
  lastSound: number;
  report: CancellerReport | null;
  active: boolean;
}

const state: State = {
  node: null,
  referenceInput: null,
  merger: null,
  gain: null,
  analyzer: null,
  buffer: null,
  timer: null,
  lastSound: 0,
  report: null,
  active: false,
};

let workletLoaded = false;

export const cancellerReport = (): CancellerReport | null => state.report;
export const cancellationActive = (): boolean => state.active;
export const gateGain = (): number | null => state.gain?.gain.value ?? null;

/**
 * Try the mix-minus; returns null if it doesn't, so the gate can take over on its own.
 */
export async function startCancellation(
  captured: MediaStream,
): Promise<MediaStream | null> {
  const context = getContext();
  const master = getMaster();
  if (!context?.audioWorklet || !master) return null;

  try {
    if (!workletLoaded) {
      await context.audioWorklet.addModule("mix-minus.js");
      workletLoaded = true;
    }
    const node = new AudioWorkletNode(context, "mix-minus", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 4,
      channelCountMode: "explicit",
      channelInterpretation: "discrete",
    });
    const destination = context.createMediaStreamDestination();

    // Channels 0 and 1: what was captured. Channels 2 and 3: what we're playing.
    // Two separate entries were not enough to deliver the reference.
    const merger = context.createChannelMerger(4);
    const captureSplitter = context.createChannelSplitter(2);
    const referenceSplitter = context.createChannelSplitter(2);
    // The master outputs mono when there are only mono voices playing, and the splitter (always
    // "discrete", does not accept anything else) does not spread mono: the right channel
    // came in silence. The reference was half as much — an estimated gain of
    // double — and the subtraction took away twice as much of the echo on the left and nothing on the left.
    // right. A stereo node before each splitter makes the mono become L=R.
    const toStereo = () =>
      new GainNode(context, {
        channelCount: 2,
        channelCountMode: "explicit",
        channelInterpretation: "speakers",
      });
    const captureStereo = toStereo();
    const referenceStereo = toStereo();
    context
      .createMediaStreamSource(captured)
      .connect(captureStereo)
      .connect(captureSplitter);
    master.connect(referenceStereo).connect(referenceSplitter);
    captureSplitter.connect(merger, 0, 0);
    captureSplitter.connect(merger, 1, 1);
    referenceSplitter.connect(merger, 0, 2);
    referenceSplitter.connect(merger, 1, 3);
    merger.connect(node);
    node.connect(destination);

    node.port.onmessage = ({ data }) => {
      // The worklet asks to search for the echo path (FFTs too large for the
      // audio thread) and receives the response through the same port.
      if (data?.tipo === "amostras") {
        const path = estimateEchoPath(
          data.capturado,
          data.referencia,
          context.sampleRate,
        );
        node.port.postMessage({
          tipo: "caminho",
          ...(path
            ? {
                atraso: path.delay,
                ganho: path.gain,
                confianca: path.confidence,
              }
            : { atraso: 0, ganho: 0, confianca: 0 }),
        });
        return;
      }
      state.report = data as CancellerReport;
    };
    state.node = node;
    state.referenceInput = referenceStereo;
    state.merger = merger;
    state.active = true;
    return destination.stream;
  } catch (failure) {
    console.warn("Mix-minus unavailable:", failure);
    return null;
  }
}

/**
 * Gate: last line of defense, over the signal that goes out to others.
 */
export function startGate(stream: MediaStream): MediaStream {
  const context = getContext();
  const master = getMaster();
  if (!context || !master) return stream;

  try {
    state.gain = context.createGain();
    const destination = context.createMediaStreamDestination();
    context.createMediaStreamSource(stream).connect(state.gain).connect(destination);

    state.analyzer = context.createAnalyser();
    state.analyzer.fftSize = 512;
    state.buffer = new Float32Array(
      new ArrayBuffer(state.analyzer.fftSize * 4),
    );
    master.connect(state.analyzer);

    if (state.timer) clearInterval(state.timer);
    state.timer = window.setInterval(updateGate, 90);
    return destination.stream;
  } catch (failure) {
    console.warn("No echo protection:", failure);
    closeProtection();
    return stream;
  }
}

function updateGate(): void {
  const context = getContext();
  if (!state.gain || !state.analyzer || !state.buffer || !context) return;

  state.analyzer.getFloatTimeDomainData(state.buffer);
  let peak = 0;
  for (const value of state.buffer) peak = Math.max(peak, Math.abs(value));

  const emitting = peak > AUDIO.emissionThreshold;
  if (emitting) state.lastSound = performance.now();
  const holding = performance.now() - state.lastSound < AUDIO.gateHold;
  const acting = emitting || holding;

  // Only MEASURED reduction eliminates the gate.
  //
  // "reliable" just says that the estimator accepted a gain multiple times
  // in a row — not that it took anything away. Trusting it left the
  // gate open with reducao_dB = 0, that is, without any cancellation, and the
  // return came back. What proves that the sound itself came out of the signal is the energy that
  // entered against the one that left.
  const cancellingWell =
    state.active &&
    Boolean(state.report?.confiavel) &&
    (state.report?.reducao_dB ?? 0) >= AUDIO.reductionThatSkipsGate;
  const target = acting && !cancellingWell ? 0 : 1;
  state.gain.gain.setTargetAtTime(
    target,
    context.currentTime,
    // It closes quickly (the echo doesn't wait) and reopens slowly, for the sound to return
    // not sound like a bump.
    target === 0 ? 0.01 : 0.2,
  );
}

export function closeProtection(): void {
  const master = getMaster();
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
  if (state.analyzer && master) {
    try {
      master.disconnect(state.analyzer);
    } catch {
      /*
 * already disconnected
 */
    }
  }
  if (state.referenceInput && master) {
    try {
      master.disconnect(state.referenceInput);
    } catch {
      /*
 * already disconnected
 */
    }
  }
  state.merger?.disconnect();
  if (state.node) state.node.port.onmessage = null;
  state.node?.disconnect();
  state.node = null;
  state.referenceInput = null;
  state.merger = null;
  state.analyzer = null;
  state.buffer = null;
  state.gain = null;
  state.report = null;
  state.active = false;
}
