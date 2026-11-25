import { describe, expect, it } from "vitest";
import { maxBandwidth, videoConstraints } from "./quality";

describe("stream quality", () => {
  it("gives more bandwidth to those who ask for more resolution", () => {
    const lower = maxBandwidth({ altura: 720, fps: 30, audio: 128_000 });
    const higher = maxBandwidth({ altura: 1440, fps: 30, audio: 128_000 });
    expect(higher).toBeGreaterThan(lower);
  });

  it("reserves extra bandwidth for 60 fps", () => {
    const thirty = maxBandwidth({ altura: 1080, fps: 30, audio: 128_000 });
    const sixty = maxBandwidth({ altura: 1080, fps: 60, audio: 128_000 });
    expect(sixty).toBeGreaterThan(thirty);
  });

  it("native resolution does not impose a size limit", () => {
    const constraints = videoConstraints({ altura: 0, fps: 30, audio: 128_000 });
    expect(constraints.height).toBeUndefined();
    expect(constraints.frameRate).toEqual({ max: 30 });
  });

  it("limits width and height while keeping 16:9", () => {
    const constraints = videoConstraints({ altura: 1080, fps: 30, audio: 128_000 });
    expect(constraints.height).toEqual({ max: 1080 });
    expect(constraints.width).toEqual({ max: 1920 });
  });
});
