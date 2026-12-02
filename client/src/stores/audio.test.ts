import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE, DEFAULTS } from "@/config";
import { useAudio } from "./audio";

describe("audio store", () => {
  afterEach(() => {
    delete (window as { vertice?: unknown }).vertice;
  });

  beforeEach(() => {
    useAudio.setState({ volumes: {}, masterVolume: 1, microphoneGain: 1 });
    localStorage.clear();
  });

  it("returns the default for those who have never had the volume adjusted", () => {
    expect(useAudio.getState().volumesOf("marina")).toEqual(DEFAULTS.volumes);
  });

  it("saves the volume by name, to survive the ID change", () => {
    useAudio.getState().adjustVolume("marina", { voz: 0.4 });
    expect(useAudio.getState().volumesOf("marina").voz).toBe(0.4);
    expect(JSON.parse(localStorage.getItem(STORAGE.volumes) ?? "{}")).toEqual({
      marina: { ...DEFAULTS.volumes, voz: 0.4 },
    });
  });

  it("muting does not erase the chosen volume", () => {
    useAudio.getState().adjustVolume("ana", { voz: 1.6 });
    useAudio.getState().adjustVolume("ana", { silenciado: true });
    expect(useAudio.getState().volumesOf("ana")).toMatchObject({
      voz: 1.6,
      silenciado: true,
    });
  });

  it("persists overall volume as readable number", () => {
    useAudio.getState().setMasterVolume(1.5);
    expect(localStorage.getItem(STORAGE.masterVolume)).toBe("1.5");
  });

  it("mirrors device-wide audio choices to the main process", () => {
    const save = vi.fn(async () => ({}));
    (window as { vertice?: unknown }).vertice = {
      desktop: true,
      salvarPreferencias: save,
    };
    useAudio.getState().setMasterVolume(0.9);
    useAudio.getState().setMicrophoneGain(1.5);
    useAudio.getState().setSoundNotices(false);
    expect(save).toHaveBeenCalledWith({
      audio: { [STORAGE.masterVolume]: "0.9" },
    });
    expect(save).toHaveBeenCalledWith({
      audio: { [STORAGE.microphoneGain]: "1.5" },
    });
    expect(save).toHaveBeenCalledWith({
      audio: { [STORAGE.soundNotices]: "0" },
    });
    delete (window as { vertice?: unknown }).vertice;
  });

  it("hydrates the device-wide audio choices without writing them back", () => {
    const save = vi.fn(async () => ({}));
    (window as { vertice?: unknown }).vertice = {
      desktop: true,
      salvarPreferencias: save,
    };
    localStorage.setItem(STORAGE.masterVolume, "0.8");
    localStorage.setItem(STORAGE.microphoneGain, "1.4");
    localStorage.setItem(STORAGE.soundNotices, "0");
    localStorage.setItem(STORAGE.microphoneMode, "off");
    useAudio.getState().hydrateAudio();
    expect(useAudio.getState().masterVolume).toBe(0.8);
    expect(useAudio.getState().microphoneGain).toBe(1.4);
    expect(useAudio.getState().soundNotices).toBe(false);
    expect(useAudio.getState().noiseSuppressionMode).toBe("off");
    expect(save).not.toHaveBeenCalled();
    delete (window as { vertice?: unknown }).vertice;
  });

  it("keeps the three-state noise mode and the browser constraint in sync", () => {
    useAudio.getState().setNoiseSuppressionMode("rnnoise");
    expect(useAudio.getState().noiseSuppressionMode).toBe("rnnoise");
    expect(
      useAudio.getState().microphonePreferences.noiseSuppression,
    ).toBe(false);

    useAudio.getState().setNoiseSuppressionMode("web");
    expect(
      useAudio.getState().microphonePreferences.noiseSuppression,
    ).toBe(true);
    expect(localStorage.getItem(STORAGE.microphoneMode)).toBe("web");
  });
});

describe("microphone sensitivity", () => {
  beforeEach(() => localStorage.clear());

  it("is saved as amplitude, not as a control value", () => {
    useAudio.getState().setSensitivity(0.12);
    expect(localStorage.getItem(STORAGE.sensitivity)).toBe("0.12");
  });

  it("converts the raw value recorded by a previous version", async () => {
    // 10 as amplitude would keep the microphone closed forever.
    localStorage.setItem(STORAGE.sensitivity, "10");
    vi.resetModules();
    const { useAudio: reloaded } = await import("./audio");
    expect(reloaded.getState().sensitivity).toBeCloseTo(0.1);
  });

  it("never exceeds the maximum possible range", async () => {
    localStorage.setItem(STORAGE.sensitivity, "5000");
    vi.resetModules();
    const { useAudio: reloaded } = await import("./audio");
    expect(reloaded.getState().sensitivity).toBeLessThanOrEqual(1);
  });
});

describe("audio devices", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });

  it("starts at system default", () => {
    expect(useAudio.getState().microphoneId).toBe("");
    expect(useAudio.getState().outputId).toBe("");
  });

  it("saves choices and reads them back when opening", async () => {
    useAudio.getState().setMicrophoneId("mic-usb");
    useAudio.getState().setOutputId("headphones");
    expect(localStorage.getItem(STORAGE.microphoneId)).toBe("mic-usb");
    expect(localStorage.getItem(STORAGE.outputId)).toBe("headphones");

    const { useAudio: reopened } = await import("./audio");
    expect(reopened.getState()).toMatchObject({
      microphoneId: "mic-usb",
      outputId: "headphones",
    });
  });

  it("returning to default deletes the saved choice", () => {
    useAudio.getState().setOutputId("headphones");
    useAudio.getState().setOutputId("");
    expect(localStorage.getItem(STORAGE.outputId)).toBeNull();
  });
});
