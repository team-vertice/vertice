import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  capturaDeTelaNativaDisponivel,
  iniciarCapturaDeTelaNativa,
} from "./screen-capture";

const ouvinte = vi.hoisted(() => ({
  frame: null as ((data: Record<string, unknown>) => void) | null,
  stopped: null as ((data: Record<string, unknown>) => void) | null,
}));

const remover = vi.fn(async () => undefined);
const pararNativo = vi.fn(async () => ({ active: false }));
const iniciarNativo = vi.fn(async () => ({
  active: true,
  width: 576,
  height: 1280,
  fps: 12,
}));
const adicionarOuvinte = vi.fn(
  async (event: "frame" | "stopped", listener: (data: Record<string, unknown>) => void) => {
    ouvinte[event] = listener;
    return { remove: remover };
  },
);

const trilha = { contentHint: "", stop: vi.fn() };
const fluxo = {
  getVideoTracks: () => [trilha],
  getTracks: () => [trilha],
} as unknown as MediaStream;

describe("native Android screen capture", () => {
  beforeEach(() => {
    ouvinte.frame = null;
    ouvinte.stopped = null;
    vi.clearAllMocks();
    vi.stubGlobal("Capacitor", {
      isNativePlatform: () => true,
      getPlatform: () => "android",
      Plugins: {
        ScreenCapture: {
          start: iniciarNativo,
          stop: pararNativo,
          addListener: adicionarOuvinte,
        },
      },
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    Object.defineProperty(HTMLCanvasElement.prototype, "captureStream", {
      configurable: true,
      value: vi.fn(() => fluxo),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("is available only with the native Android plugin", () => {
    expect(capturaDeTelaNativaDisponivel()).toBe(true);
    vi.stubGlobal("Capacitor", {
      isNativePlatform: () => false,
      getPlatform: () => "web",
      Plugins: {},
    });
    expect(capturaDeTelaNativaDisponivel()).toBe(false);
  });

  it("turns the native frames into a canvas stream and stops the plugin", async () => {
    const captura = await iniciarCapturaDeTelaNativa(vi.fn());
    expect(iniciarNativo).toHaveBeenCalledOnce();
    expect(adicionarOuvinte).toHaveBeenCalledWith("frame", expect.any(Function));
    expect(adicionarOuvinte).toHaveBeenCalledWith("stopped", expect.any(Function));
    expect(captura?.stream).toBe(fluxo);

    await captura?.parar();
    expect(remover).toHaveBeenCalled();
    expect(trilha.stop).toHaveBeenCalled();
    expect(pararNativo).toHaveBeenCalledOnce();
  });

  it("notifies the app when the system stops the projection", async () => {
    const aoParar = vi.fn();
    await iniciarCapturaDeTelaNativa(aoParar);
    ouvinte.stopped?.({});
    expect(aoParar).toHaveBeenCalledOnce();
    expect(trilha.stop).toHaveBeenCalled();
  });
});
