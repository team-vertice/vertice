import { beforeEach, describe, expect, it, vi } from "vitest";
import { ARMAZENAMENTO, PADROES } from "@/config";
import { useAudio } from "./audio";

describe("audio store", () => {
  beforeEach(() => {
    useAudio.setState({ volumes: {}, volumeGeral: 1, ganhoDoMicrofone: 1 });
    localStorage.clear();
  });

  it("returns the default for those who have never had the volume adjusted", () => {
    expect(useAudio.getState().volumesDe("marina")).toEqual(PADROES.volumes);
  });

  it("saves the volume by name, to survive the ID change", () => {
    useAudio.getState().ajustarVolume("marina", { voz: 0.4 });
    expect(useAudio.getState().volumesDe("marina").voz).toBe(0.4);
    expect(JSON.parse(localStorage.getItem(ARMAZENAMENTO.volumes) ?? "{}")).toEqual({
      marina: { ...PADROES.volumes, voz: 0.4 },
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
    useAudio.getState().definirVolumeGeral(1.5);
    expect(localStorage.getItem(ARMAZENAMENTO.volumeGeral)).toBe("1.5");
  });
});

describe("sensibilidade do microfone", () => {
  beforeEach(() => localStorage.clear());

  it("is saved as amplitude, not as control role", () => {
    useAudio.getState().definirSensibilidade(0.12);
    expect(localStorage.getItem(ARMAZENAMENTO.sensibilidade)).toBe("0.12");
  });

  it("converts the raw value that a previous version recorded", async () => {
    // 10 as amplitude would keep the microphone closed forever.
    localStorage.setItem(ARMAZENAMENTO.sensibilidade, "10");
    vi.resetModules();
    const { useAudio: recarregada } = await import("./audio");
    expect(recarregada.getState().sensibilidade).toBeCloseTo(0.1);
  });

  it("never exceeds the maximum possible range", async () => {
    localStorage.setItem(ARMAZENAMENTO.sensibilidade, "5000");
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
    expect(localStorage.getItem(ARMAZENAMENTO.microfoneId)).toBe("mic-usb");
    expect(localStorage.getItem(ARMAZENAMENTO.saidaId)).toBe("fone");

    const { useAudio: reaberto } = await import("./audio");
    expect(reaberto.getState()).toMatchObject({
      microfoneId: "mic-usb",
      saidaId: "fone",
    });
  });

  it("returning to default deletes the saved choice", () => {
    useAudio.getState().definirSaidaId("fone");
    useAudio.getState().definirSaidaId("");
    expect(localStorage.getItem(ARMAZENAMENTO.saidaId)).toBeNull();
  });
});
