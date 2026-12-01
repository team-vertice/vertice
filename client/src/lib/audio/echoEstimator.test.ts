import { describe, expect, it } from "vitest";
import { estimateEchoPath, fft } from "./echoEstimator";

function noise(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 31 - 1;
  };
}

/**
 * Synthetic voice: noise in sentences, with a pause in the middle.
 */
function scene(n: number, delay: number, gain: number, music = 0.3) {
  const draw = noise(3);
  const reference = new Float32Array(n);
  for (let i = 0; i < n; i += 1)
    reference[i] = i % 48000 < 30000 ? 0.2 * draw() : 0;
  const captured = new Float32Array(n);
  for (let i = 0; i < n; i += 1)
    captured[i] =
      music * Math.sin((2 * Math.PI * 440 * i) / 48000) +
      (i >= delay ? gain * reference[i - delay]! : 0);
  return { captured, reference };
}

describe("fft", () => {
  it("round trip returns the signal", () => {
    const re = Float64Array.from({ length: 64 }, (_, i) => Math.sin(i) + i / 10);
    const original = Float64Array.from(re);
    const im = new Float64Array(64);
    fft(re, im);
    fft(re, im, true);
    for (let i = 0; i < 64; i += 1) expect(re[i]).toBeCloseTo(original[i]!, 9);
  });
});

describe("estimateEchoPath", () => {
  it("finds delay and gain with music dominating capture", () => {
    const { captured, reference } = scene(65536, 2818, 0.343);
    const path = estimateEchoPath(captured, reference, 48000);
    expect(path?.delay).toBe(2818);
    // The music correlates somewhat with the voice in a finite window: few per
    // error rate, which still removes ~30 dB from the echo and the worklet refines it later.
    expect(Math.abs((path?.gain ?? 0) / 0.343 - 1)).toBeLessThan(0.05);
    expect(path?.confidence).toBeGreaterThan(6);
  });

  it("finds long delays, close to half a second", () => {
    const { captured, reference } = scene(65536, 22000, 0.5);
    expect(estimateEchoPath(captured, reference, 48000)?.delay).toBe(22000);
  });

  it("does not create an echo when the capture does not have our sound", () => {
    const { captured, reference } = scene(65536, 2818, 0);
    const path = estimateEchoPath(captured, reference, 48000);
    expect(path?.confidence ?? 0).toBeLessThan(6);
  });

  it("with the reference silent there is nothing to estimate", () => {
    const captured = scene(65536, 0, 0).captured;
    expect(estimateEchoPath(captured, new Float32Array(65536), 48000)).toBeNull();
  });
});
