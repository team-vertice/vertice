import { describe, expect, it } from "vitest";
import { moverFim, moverInicio, moverTrecho, picos, trechoInicial } from "./audio";

describe("trecho do efeito", () => {
  it("starts with the first 10 s, or the entire audio if it is shorter", () => {
    expect(trechoInicial(30)).toEqual({ inicio: 0, fim: 10 });
    expect(trechoInicial(4)).toEqual({ inicio: 0, fim: 4 });
  });

  it("the left handle does not let the window exceed 10 s or cross the right", () => {
    expect(moverInicio(0, 25).inicio).toBe(15);
    expect(moverInicio(24.9, 25).inicio).toBeCloseTo(24.8);
    expect(moverInicio(-3, 8).inicio).toBe(0);
  });

  it("the handle on the right also respects the 10 s and the end of the audio", () => {
    expect(moverFim(40, 5, 30).fim).toBe(15);
    expect(moverFim(40, 25, 30).fim).toBe(30);
    expect(moverFim(5.05, 5, 30).fim).toBeCloseTo(5.2);
  });

  it("swiping maintains the size and stays within the audio", () => {
    expect(moverTrecho({ inicio: 2, fim: 7 }, 100, 20)).toEqual({ inicio: 15, fim: 20 });
    expect(moverTrecho({ inicio: 2, fim: 7 }, -100, 20)).toEqual({ inicio: 0, fim: 5 });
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
    expect([...picos(buffer, 2)]).toEqual([0.5, 1]);
  });
});
