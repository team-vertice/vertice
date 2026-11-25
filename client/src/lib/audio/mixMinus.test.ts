// The mix-minus worklet running for real, fed with synthetic signals
// that imitate Windows loopback: what the app plays comes back in the capture as
// a digital copy, delayed and with another volume, added to the sound of other
// programs.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { estimateEchoPath } from "./echoEstimator";

interface Report {
  confiavel: boolean;
  ganho: number;
  atraso_ms: number;
  reducao_dB: number;
}

type Message =
  | ({ tipo: "relatorio" } & Report)
  | { tipo: "amostras"; capturado: Float32Array; referencia: Float32Array };

type Processor = {
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
  port: {
    postMessage(message: Message, transfer?: unknown[]): void;
    onmessage: ((event: { data: unknown }) => void) | null;
  };
};

const SAMPLE_RATE = 48000;
const FRAME = 128;
let MixMinus: new () => Processor;

beforeAll(async () => {
  vi.stubGlobal("sampleRate", SAMPLE_RATE);
  vi.stubGlobal(
    "AudioWorkletProcessor",
    class {
      port = { postMessage: (_: Message) => {}, onmessage: null };
    },
  );
  vi.stubGlobal("registerProcessor", (_: string, processor: typeof MixMinus) => {
    MixMinus = processor;
  });
  // @ts-expect-error -- plain JS worklet module, without types
  await import("../../../public/mix-minus.js");
});

/**
 * Deterministic generator, so the test does not depend on luck.
 */
function noise(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 31 - 1;
  };
}

/**
 * Run the canceller for `seconds`. The "voice" (reference) speaks in phrases of
 * 1.2 s with pauses of 0.8 s — real speech has pauses, and it was there that the
 * canceller forgot the echo. The background music is a continuous tone.
 */
function simulate(
  seconds: number,
  {
    delay_ms = 58.7,
    gain = 0.343,
    referenceTone = false,
  }: { delay_ms?: number; gain?: number; referenceTone?: boolean } = {},
) {
  const mix = new MixMinus();
  const reports: Report[] = [];
  // The same back and forth that protection.ts does in the app: sample for the estimator, and the
  // echo path back to the worklet.
  mix.port.postMessage = (message) => {
    if (message.tipo === "relatorio") reports.push(message);
    else {
      const path = estimateEchoPath(
        message.capturado,
        message.referencia,
        SAMPLE_RATE,
      );
      mix.port.onmessage?.({
        data: {
          tipo: "caminho",
          ...(path
            ? {
                atraso: path.delay,
                ganho: path.gain,
                confianca: path.confidence,
              }
            : { atraso: 0, ganho: 0, confianca: 0 }),
        },
      });
    }
  };

  const exactDelay = (delay_ms / 1000) * SAMPLE_RATE;
  const delay = referenceTone ? exactDelay : Math.round(exactDelay);
  const total = seconds * SAMPLE_RATE;
  const voice = new Float32Array(total + Math.ceil(delay));
  const draw = noise(7);
  for (let n = 0; n < total; n += 1)
    voice[n] = referenceTone
      ? 0.2 * Math.sin((2 * Math.PI * 880 * n) / SAMPLE_RATE)
      : n % (2 * SAMPLE_RATE) < 1.2 * SAMPLE_RATE
        ? 0.2 * draw()
        : 0;

  // Energy of the echo that entered versus that of what was left at the exit. The music is
  // known, so what is left is exactly the music output minus the echo.
  let echoBefore = 0;
  let echoAfter = 0;
  let musicBefore = 0;
  let musicAfter = 0;

  for (let start = 0; start < total; start += FRAME) {
    const capL = new Float32Array(FRAME);
    const capR = new Float32Array(FRAME);
    const refL = new Float32Array(FRAME);
    const refR = new Float32Array(FRAME);
    const music = new Float32Array(FRAME);
    for (let i = 0; i < FRAME; i += 1) {
      const n = start + i;
      const tone = 0.3 * Math.sin((2 * Math.PI * 440 * n) / SAMPLE_RATE);
      music[i] = tone;
      const echoIndex = n - delay;
      const echoBase = Math.floor(echoIndex);
      const echoFraction = echoIndex - echoBase;
      const echo =
        echoBase >= 0
          ? gain *
            (voice[echoBase]! * (1 - echoFraction) +
              voice[echoBase + 1]! * echoFraction)
          : 0;
      capL[i] = capR[i] = tone + echo;
      refL[i] = refR[i] = voice[n]!;
    }
    const outL = new Float32Array(FRAME);
    const outR = new Float32Array(FRAME);
    mix.process([[capL, capR, refL, refR]], [[outL, outR]]);

    // It only measures the second half: the first is the time to learn.
    if (start < total / 2) continue;
    for (let i = 0; i < FRAME; i += 1) {
      const tone = music[i]!;
      const echo = capL[i]! - tone;
      echoBefore += echo * echo;
      echoAfter += (outL[i]! - tone) ** 2;
      musicBefore += tone * tone;
      musicAfter += outL[i]! * tone;
    }
  }
  return {
    reports,
    suppression_dB: 10 * Math.log10(echoBefore / (echoAfter || 1e-30)),
    // Projection of the output onto the music: 1 = passed completely.
    music: musicAfter / musicBefore,
  };
}

describe("mix-minus", () => {
  it("removes the call's voice from capture, even with pauses in speech", () => {
    const { suppression_dB } = simulate(16);
    expect(suppression_dB).toBeGreaterThan(30);
  });

  it("remains reliable during pauses, and reports echo reduction", () => {
    const { reports } = simulate(16);
    const lastReports = reports.slice(-6);
    expect(lastReports.every((r) => r.confiavel)).toBe(true);
    // The ruler that dispenses with the gate: with the music loud in the mix, measuring the
    // total energy gave ~0 dB even when cancelling.
    expect(Math.min(...lastReports.map((r) => r.reducao_dB))).toBeGreaterThanOrEqual(10);
    for (const r of lastReports) expect(r.atraso_ms).toBeCloseTo(58.7, 0);
  });

  it("cancels loopback with the delay observed on Windows", () => {
    const { reports, suppression_dB } = simulate(16, { delay_ms: 147 });
    const lastReports = reports.slice(-6);
    expect(suppression_dB).toBeGreaterThan(30);
    expect(lastReports.every((r) => r.confiavel)).toBe(true);
    expect(Math.min(...lastReports.map((r) => r.reducao_dB))).toBeGreaterThanOrEqual(10);
    for (const r of lastReports) expect(r.atraso_ms).toBeCloseTo(147, 0);
  });

  it("cancels a continuous call tone without amplifying it", () => {
    const result = simulate(8, {
      delay_ms: 0.7,
      gain: 0.08,
      referenceTone: true,
    });
    expect(result.suppression_dB).toBeGreaterThan(30);
  });

  it("does not affect the sound of other programs", () => {
    const { music } = simulate(16);
    expect(music).toBeCloseTo(1, 2);
  });
});
