import { beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE, DEFAULTS } from "@/config";
import { useAudio } from "./audio";

describe("audio store", () => {
  beforeEach(() => {
    useAudio.setState({ volumes: {}, volumeGeral: 1, ganhoDoMicrofone: 1 });
    localStorage.clear();
  });

  it("returns the default for those who have never had the volume adjusted", () => {
    expect(useAudio.getState().volumesDe("marina")).toEqual(DEFAULTS.volumes);
  });

  it("saves the volume by name, to survive the ID change", () => {
    useAudio.getState().ajustarVolume("marina", { voz: 0.4 });
    expect(useAudio.getState().volumesDe("marina").voz).toBe(0.4);
    expect(JSON.parse(localStorage.getItem(STORAGE.volumes) ?? "{}")).toEqual({
      marina: { ...DEFAULTS.volumes, voz: 0.4 },
    });
  });

  it("muting does not erase the chosen volume", () => {
    useAudio.getState().ajustarVolume("ana", { voz: 1.6 });
    useAudio.getState().ajustarVolume("ana", { silenciado: true });
    expect(useAudio.getState().volumesDe("ana")).toMatchObject({
      voz: 1.6,
      silenciado: true,
    });
  });

  it("persists overall volume as readable number", () => {
    useAudio.getState().setMasterVolume(1.5);
    expect(localStorage.getItem(STORAGE.masterVolume)).toBe("1.5");
  });

  it("keeps the three-state noise mode and the browser constraint in sync", () => {
    useAudio.getState().definirSupressaoDeRuido("rnnoise");
    expect(useAudio.getState().supressaoDeRuido).toBe("rnnoise");
    expect(
      useAudio.getState().preferenciasDoMicrofone.noiseSuppression,
    ).toBe(false);

    useAudio.getState().definirSupressaoDeRuido("web");
    expect(
      useAudio.getState().preferenciasDoMicrofone.noiseSuppression,
    ).toBe(true);
    expect(localStorage.getItem(STORAGE.microphoneMode)).toBe("web");
  });
});

describe("sensibilidade do microfone", () => {
  beforeEach(() => localStorage.clear());

  it("is saved as amplitude, not as control role", () => {
    useAudio.getState().setSensitivity(0.12);
    expect(localStorage.getItem(STORAGE.sensitivity)).toBe("0.12");
  });

  it("converts the raw value that a previous version recorded", async () => {
    // 10 as amplitude would keep the microphone closed forever.
    localStorage.setItem(STORAGE.sensitivity, "10");
    vi.resetModules();
    const { useAudio: recarregada } = await import("./audio");
    expect(recarregada.getState().sensibilidade).toBeCloseTo(0.1);
  });

  it("never exceeds the maximum possible range", async () => {
    localStorage.setItem(STORAGE.sensitivity, "5000");
    vi.resetModules();
    const { useAudio: recarregada } = await import("./audio");
    expect(recarregada.getState().sensibilidade).toBeLessThanOrEqual(1);
  });
});

describe("audio devices", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });

  it("starts at system default", () => {
    expect(useAudio.getState().microfoneId).toBe("");
    expect(useAudio.getState().saidaId).toBe("");
  });

  it("saves choices and reads them back when opening", async () => {
    useAudio.getState().definirMicrofoneId("mic-usb");
    useAudio.getState().definirSaidaId("fone");
    expect(localStorage.getItem(STORAGE.microphoneId)).toBe("mic-usb");
    expect(localStorage.getItem(STORAGE.outputId)).toBe("fone");

    const { useAudio: reaberto } = await import("./audio");
    expect(reaberto.getState()).toMatchObject({
      microfoneId: "mic-usb",
      saidaId: "fone",
    });
  });

  it("returning to default deletes the saved choice", () => {
    useAudio.getState().definirSaidaId("fone");
    useAudio.getState().definirSaidaId("");
    expect(localStorage.getItem(STORAGE.outputId)).toBeNull();
  });
});
