import { describe, expect, it } from "vitest";
import {
  ajustarQualidadeAoCaps,
  maxBandwidthDaCamera,
  qualidadeInicial,
  qualidadesDisponiveis,
  rotuloDaQualidade,
  type CameraCapabilities,
} from "./camera-quality";

const caps = (
  alturaMax: number,
  fpsMax: number,
): CameraCapabilities => ({
  larguraMax: Math.round((alturaMax * 16) / 9),
  alturaMax,
  fpsMax,
});

describe("camera quality", () => {
  it("offers only resolutions and frame rates the device supports", () => {
    const lista = qualidadesDisponiveis(caps(480, 30));
    expect(lista.map((item) => item.altura)).toEqual([480, 360]);
    expect(lista.every((item) => item.fps <= 30)).toBe(true);
    expect(lista.some((item) => item.altura > 480)).toBe(false);
  });

  it("offers 60 fps only on the highest resolution, when supported", () => {
    const lista = qualidadesDisponiveis(caps(1080, 60));
    expect(lista[0]).toEqual({ altura: 1080, fps: 60 });
    expect(lista).toContainEqual({ altura: 1080, fps: 30 });
    expect(lista).toContainEqual({ altura: 720, fps: 30 });
    expect(lista).not.toContainEqual({ altura: 720, fps: 60 });
  });

  it("starts at 720p30 and drops to the best resolution below it", () => {
    expect(qualidadeInicial(caps(1080, 60))).toEqual({ altura: 720, fps: 30 });
    expect(qualidadeInicial(caps(480, 30))).toEqual({ altura: 480, fps: 30 });
  });

  it("adjusts an unsupported choice to what the new device can do", () => {
    expect(ajustarQualidadeAoCaps({ altura: 1080, fps: 60 }, caps(720, 30))).toEqual({
      altura: 720,
      fps: 30,
    });
    expect(ajustarQualidadeAoCaps({ altura: 720, fps: 30 }, caps(1080, 60))).toEqual({
      altura: 720,
      fps: 30,
    });
  });

  it("labels quality and gives more bandwidth to bigger/faster video", () => {
    expect(rotuloDaQualidade({ altura: 720, fps: 30 })).toBe("720p · 30 fps");
    expect(
      maxBandwidthDaCamera({ altura: 1080, fps: 30 }),
    ).toBeGreaterThan(maxBandwidthDaCamera({ altura: 720, fps: 30 }));
    expect(
      maxBandwidthDaCamera({ altura: 1080, fps: 60 }),
    ).toBeGreaterThan(maxBandwidthDaCamera({ altura: 1080, fps: 30 }));
  });
});
