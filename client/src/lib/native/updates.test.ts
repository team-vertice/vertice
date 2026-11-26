import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  androidUpdateAvailable,
  androidAppInfo,
  installAndroidUpdate,
} from "./updates";

const removeListener = vi.fn(async () => undefined);
const install = vi.fn(async () => ({ ready: true }));
const listener = vi.hoisted(() => ({
  progress: null as ((data: { percentual?: number }) => void) | null,
}));
const addListener = vi.fn(
  async (
    _evento: string,
    callback: (data: { percentual?: number }) => void,
  ) => {
    listener.progress = callback;
    return { remove: removeListener };
  },
);

const withCapacitor = (plugin: unknown) => {
  vi.stubGlobal("Capacitor", {
    isNativePlatform: () => true,
    getPlatform: () => "android",
    Plugins: { AppUpdate: plugin },
  });
};

describe("Android app update", () => {
  beforeEach(() => {
    listener.progress = null;
    vi.clearAllMocks();
    withCapacitor({
      info: async () => ({ versionName: "2.7.0", versionCode: 20700 }),
      install: install,
      addListener: addListener,
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("is available only inside the native Android app", async () => {
    expect(androidUpdateAvailable()).toBe(true);
    expect(await androidAppInfo()).toEqual({
      versionName: "2.7.0",
      versionCode: 20700,
    });

    vi.stubGlobal("Capacitor", {
      isNativePlatform: () => false,
      getPlatform: () => "web",
      Plugins: {},
    });
    expect(androidUpdateAvailable()).toBe(false);
    expect(await androidAppInfo()).toBeNull();
  });

  it("listens for progress while installing and removes the listener", async () => {
    const progress: number[] = [];
    const resultado = await installAndroidUpdate(
      "https://vertice.exemplo/vertice.apk",
      "hash",
      (valor) => progress.push(valor),
    );
    expect(resultado.ready).toBe(true);
    expect(addListener).toHaveBeenCalledWith("progress", expect.any(Function));
    listener.progress?.({ percentual: 42 });
    expect(progress).toEqual([42]);
    expect(removeListener).toHaveBeenCalledOnce();
  });
});
