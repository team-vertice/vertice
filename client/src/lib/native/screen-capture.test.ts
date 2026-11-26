import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  nativeScreenCaptureAvailable,
  startNativeScreenCapture,
} from "./screen-capture";

const listener = vi.hoisted(() => ({
  frame: null as ((data: Record<string, unknown>) => void) | null,
  stopped: null as ((data: Record<string, unknown>) => void) | null,
}));

const remove = vi.fn(async () => undefined);
const stopNative = vi.fn(async () => ({ active: false }));
const startNative = vi.fn(async () => ({
  active: true,
  width: 576,
  height: 1280,
  fps: 12,
}));
const addListener = vi.fn(
  async (event: "frame" | "stopped", callback: (data: Record<string, unknown>) => void) => {
    listener[event] = callback;
    return { remove };
  },
);

const track = { contentHint: "", stop: vi.fn() };
const stream = {
  getVideoTracks: () => [track],
  getTracks: () => [track],
} as unknown as MediaStream;

describe("native Android screen capture", () => {
  beforeEach(() => {
    listener.frame = null;
    listener.stopped = null;
    vi.clearAllMocks();
    vi.stubGlobal("Capacitor", {
      isNativePlatform: () => true,
      getPlatform: () => "android",
      Plugins: {
        ScreenCapture: {
          start: startNative,
          stop: stopNative,
          addListener,
        },
      },
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    Object.defineProperty(HTMLCanvasElement.prototype, "captureStream", {
      configurable: true,
      value: vi.fn(() => stream),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("is available only with the native Android plugin", () => {
    expect(nativeScreenCaptureAvailable()).toBe(true);
    vi.stubGlobal("Capacitor", {
      isNativePlatform: () => false,
      getPlatform: () => "web",
      Plugins: {},
    });
    expect(nativeScreenCaptureAvailable()).toBe(false);
  });

  it("turns the native frames into a canvas stream and stops the plugin", async () => {
    const capture = await startNativeScreenCapture(vi.fn());
    expect(startNative).toHaveBeenCalledOnce();
    expect(addListener).toHaveBeenCalledWith("frame", expect.any(Function));
    expect(addListener).toHaveBeenCalledWith("stopped", expect.any(Function));
    expect(capture?.stream).toBe(stream);

    await capture?.stop();
    expect(remove).toHaveBeenCalled();
    expect(track.stop).toHaveBeenCalled();
    expect(stopNative).toHaveBeenCalledOnce();
  });

  it("notifies the app when the system stops the projection", async () => {
    const onStop = vi.fn();
    await startNativeScreenCapture(onStop);
    listener.stopped?.({});
    expect(onStop).toHaveBeenCalledOnce();
    expect(track.stop).toHaveBeenCalled();
  });
});
