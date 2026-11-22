import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  atualizacaoAndroidDisponivel,
  infoDoAppAndroid,
  instalarAtualizacaoAndroid,
} from "./updates";

const remover = vi.fn(async () => undefined);
const instalar = vi.fn(async () => ({ ready: true }));
const ouvinte = vi.hoisted(() => ({
  progresso: null as ((data: { percentual?: number }) => void) | null,
}));
const adicionar = vi.fn(
  async (
    _evento: string,
    callback: (data: { percentual?: number }) => void,
  ) => {
    ouvinte.progresso = callback;
    return { remove: remover };
  },
);

const comCapacitor = (plugin: unknown) => {
  vi.stubGlobal("Capacitor", {
    isNativePlatform: () => true,
    getPlatform: () => "android",
    Plugins: { AppUpdate: plugin },
  });
};

describe("Android app update", () => {
  beforeEach(() => {
    ouvinte.progresso = null;
    vi.clearAllMocks();
    comCapacitor({
      info: async () => ({ versionName: "2.7.0", versionCode: 20700 }),
      install: instalar,
      addListener: adicionar,
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("is available only inside the native Android app", async () => {
    expect(atualizacaoAndroidDisponivel()).toBe(true);
    expect(await infoDoAppAndroid()).toEqual({
      versionName: "2.7.0",
      versionCode: 20700,
    });

    vi.stubGlobal("Capacitor", {
      isNativePlatform: () => false,
      getPlatform: () => "web",
      Plugins: {},
    });
    expect(atualizacaoAndroidDisponivel()).toBe(false);
    expect(await infoDoAppAndroid()).toBeNull();
  });

  it("listens for progress while installing and removes the listener", async () => {
    const progresso: number[] = [];
    const resultado = await instalarAtualizacaoAndroid(
      "https://vertice.exemplo/vertice.apk",
      "hash",
      (valor) => progresso.push(valor),
    );
    expect(resultado.ready).toBe(true);
    expect(adicionar).toHaveBeenCalledWith("progress", expect.any(Function));
    ouvinte.progresso?.({ percentual: 42 });
    expect(progresso).toEqual([42]);
    expect(remover).toHaveBeenCalledOnce();
  });
});
