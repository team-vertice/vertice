import { describe, expect, it } from "vitest";
import { maxBandwidth, videoConstraints } from "./quality";

describe("stream quality", () => {
  it("gives more bandwidth to those who ask for more resolution", () => {
    const menor = maxBandwidth({ altura: 720, fps: 30, audio: 128_000 });
    const maior = maxBandwidth({ altura: 1440, fps: 30, audio: 128_000 });
    expect(maior).toBeGreaterThan(menor);
  });

  it("reserves extra bandwidth for 60 fps", () => {
    const trinta = maxBandwidth({ altura: 1080, fps: 30, audio: 128_000 });
    const sessenta = maxBandwidth({ altura: 1080, fps: 60, audio: 128_000 });
    expect(sessenta).toBeGreaterThan(trinta);
  });

  it("native resolution does not impose size limit", () => {
    const restricoes = videoConstraints({ altura: 0, fps: 30, audio: 128_000 });
    expect(restricoes.height).toBeUndefined();
    expect(restricoes.frameRate).toEqual({ max: 30 });
  });

  it("limita largura e altura mantendo 16:9", () => {
    const restricoes = videoConstraints({ altura: 1080, fps: 30, audio: 128_000 });
    expect(restricoes.height).toEqual({ max: 1080 });
    expect(restricoes.width).toEqual({ max: 1920 });
  });
});
