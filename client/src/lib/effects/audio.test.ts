import { describe, expect, it } from "vitest";
import { moveEnd, moveStart, moveClip, peaks, initialClip } from "./audio";

describe("trecho do efeito", () => {
  it("starts with the first 10 s, or the entire audio if it is shorter", () => {
    expect(initialClip(30)).toEqual({ start: 0, end: 10 });
    expect(initialClip(4)).toEqual({ start: 0, end: 4 });
  });

  it("the left handle does not let the window exceed 10 s or cross the right", () => {
    expect(moveStart(0, 25).start).toBe(15);
    expect(moveStart(24.9, 25).start).toBeCloseTo(24.8);
    expect(moveStart(-3, 8).start).toBe(0);
  });

  it("the handle on the right also respects the 10 s and the end of the audio", () => {
    expect(moveEnd(40, 5, 30).end).toBe(15);
    expect(moveEnd(40, 25, 30).end).toBe(30);
    expect(moveEnd(5.05, 5, 30).end).toBeCloseTo(5.2);
  });

  it("swiping maintains the size and stays within the audio", () => {
    expect(moveClip({ start: 2, end: 7 }, 100, 20)).toEqual({ start: 15, end: 20 });
    expect(moveClip({ start: 2, end: 7 }, -100, 20)).toEqual({ start: 0, end: 5 });
  });
});

describe("forma de onda", () => {
  it("normalizes spikes by the largest", () => {
    const data = new Float32Array([0, 0.25, 0, -0.5]);
    const buffer = {
      length: 4,
      numberOfChannels: 1,
      getChannelData: () => data,
    } as unknown as AudioBuffer;
    expect([...peaks(buffer, 2)]).toEqual([0.5, 1]);
  });
});
