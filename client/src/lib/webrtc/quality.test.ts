import { describe, expect, it } from "vitest";
import { bandaMaxima, restricoesDeVideo } from "./quality";

describe("stream quality", () => {
  it("gives more bandwidth to those who ask for more resolution", () => {
    const menor = bandaMaxima({ altura: 720, fps: 30, audio: 128_000 });
    const maior = bandaMaxima({ altura: 1440, fps: 30, audio: 128_000 });
    expect(maior).toBeGreaterThan(menor);
  });

  it("reserves extra bandwidth for 60 fps", () => {
    const trinta = bandaMaxima({ altura: 1080, fps: 30, audio: 128_000 });
    const sessenta = bandaMaxima({ altura: 1080, fps: 60, audio: 128_000 });
    expect(sessenta).toBeGreaterThan(trinta);
  });

  it("native resolution does not impose size limit", () => {
    const restricoes = restricoesDeVideo({ altura: 0, fps: 30, audio: 128_000 });
    expect(restricoes.height).toBeUndefined();
    expect(restricoes.frameRate).toEqual({ max: 30 });
  });

  it("limita largura e altura mantendo 16:9", () => {
    const restricoes = restricoesDeVideo({ altura: 1080, fps: 30, audio: 128_000 });
    expect(restricoes.height).toEqual({ max: 1080 });
    expect(restricoes.width).toEqual({ max: 1920 });
  });
});
