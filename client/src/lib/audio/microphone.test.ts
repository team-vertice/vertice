import { describe, expect, it, vi } from "vitest";
import { captureDevice, compensatedGain } from "./microphone";

const preferences = {
  noiseSuppression: true,
  echoCancellation: true,
  autoGainControl: false,
};
const stream = { id: "stream" } as unknown as MediaStream;

describe("compensated gain", () => {
  it("100% new equals the old 200% (2x scale)", () => {
    expect(compensatedGain(1, "off")).toBe(2);
    expect(compensatedGain(1, "web")).toBe(2);
    expect(compensatedGain(1, "rnnoise")).toBeCloseTo(3.9631, 3);
  });

  it("200% new equals the old 400% (4x scale)", () => {
    expect(compensatedGain(2, "off")).toBe(4);
    expect(compensatedGain(2, "web")).toBe(4);
    expect(compensatedGain(2, "rnnoise")).toBeCloseTo(7.9261, 3);
    expect(compensatedGain(0, "rnnoise")).toBe(0);
  });
});

describe("captureDevice", () => {
  it("forces AGC off during the experiment", async () => {
    const capture = vi.fn().mockResolvedValue(stream);
    await captureDevice(
      capture,
      { ...preferences, autoGainControl: true },
      "mic-usb",
    );
    expect(capture).toHaveBeenCalledWith(
      expect.objectContaining({ autoGainControl: false }),
    );
  });

  it("asks for exactly the chosen microphone", async () => {
    const capture = vi.fn().mockResolvedValue(stream);
    const result = await captureDevice(capture, preferences, "mic-usb");
    expect(capture).toHaveBeenCalledWith({
      ...preferences,
      channelCount: 1,
      deviceId: { exact: "mic-usb" },
    });
    expect(result).toEqual({ stream, usedId: "mic-usb" });
  });

  it("no choice, use the system default", async () => {
    const capture = vi.fn().mockResolvedValue(stream);
    await captureDevice(capture, preferences, "");
    expect(capture).toHaveBeenCalledWith({ ...preferences, channelCount: 1 });
  });

  it("drops to default when the chosen one no longer exists", async () => {
    const capture = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("gone", "OverconstrainedError"))
      .mockResolvedValue(stream);
    const result = await captureDevice(capture, preferences, "mic-usb");
    expect(capture).toHaveBeenLastCalledWith({ ...preferences, channelCount: 1 });
    expect(result).toEqual({ stream, usedId: "" });
  });

  it("permission denied does not turn into capture from another microphone", async () => {
    const denied = new DOMException("no", "NotAllowedError");
    const capture = vi.fn().mockRejectedValue(denied);
    await expect(captureDevice(capture, preferences, "mic-usb")).rejects.toBe(denied);
    expect(capture).toHaveBeenCalledTimes(1);
  });
});
