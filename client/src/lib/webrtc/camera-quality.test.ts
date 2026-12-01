import { describe, expect, it } from "vitest";
import {
  availableQualities,
  fitQualityToCapabilities,
  initialQuality,
  maxCameraBandwidth,
  qualityLabel,
  type CameraCapabilities,
} from "./camera-quality";

const caps = (
  maxHeight: number,
  maxFps: number,
): CameraCapabilities => ({
  maxWidth: Math.round((maxHeight * 16) / 9),
  maxHeight,
  maxFps,
});

describe("camera quality", () => {
  it("offers only resolutions and frame rates the device supports", () => {
    const list = availableQualities(caps(480, 30));
    expect(list.map((item) => item.height)).toEqual([480, 360]);
    expect(list.every((item) => item.fps <= 30)).toBe(true);
    expect(list.some((item) => item.height > 480)).toBe(false);
  });

  it("offers 60 fps only on the highest resolution, when supported", () => {
    const list = availableQualities(caps(1080, 60));
    expect(list[0]).toEqual({ height: 1080, fps: 60 });
    expect(list).toContainEqual({ height: 1080, fps: 30 });
    expect(list).toContainEqual({ height: 720, fps: 30 });
    expect(list).not.toContainEqual({ height: 720, fps: 60 });
  });

  it("starts at 720p30 and drops to the best resolution below it", () => {
    expect(initialQuality(caps(1080, 60))).toEqual({ height: 720, fps: 30 });
    expect(initialQuality(caps(480, 30))).toEqual({ height: 480, fps: 30 });
  });

  it("adjusts an unsupported choice to what the new device can do", () => {
    expect(fitQualityToCapabilities({ height: 1080, fps: 60 }, caps(720, 30))).toEqual({
      height: 720,
      fps: 30,
    });
    expect(fitQualityToCapabilities({ height: 720, fps: 30 }, caps(1080, 60))).toEqual({
      height: 720,
      fps: 30,
    });
  });

  it("labels quality and gives more bandwidth to bigger/faster video", () => {
    expect(qualityLabel({ height: 720, fps: 30 })).toBe("720p · 30 fps");
    expect(
      maxCameraBandwidth({ height: 1080, fps: 30 }),
    ).toBeGreaterThan(maxCameraBandwidth({ height: 720, fps: 30 }));
    expect(
      maxCameraBandwidth({ height: 1080, fps: 60 }),
    ).toBeGreaterThan(maxCameraBandwidth({ height: 1080, fps: 30 }));
  });
});
