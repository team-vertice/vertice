import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startRecording } from "./recorder";

class GravadorFalso {
  static isTypeSupported = (formato: string) => formato === "audio/webm;codecs=opus";
  state: RecordingState = "inactive";
  mimeType: string;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(_fluxo: MediaStream, opcoes?: { mimeType?: string }) {
    this.mimeType = opcoes?.mimeType ?? "";
  }
  start() {
    this.state = "recording";
  }
  stop() {
    this.ondataavailable?.({ data: new Blob(["voz"], { type: this.mimeType }) });
    this.state = "inactive";
    this.onstop?.();
  }
}

function microfoneFalso() {
  const trilha = { stop: vi.fn() };
  return { trilha, fluxo: { getTracks: () => [trilha] } as unknown as MediaStream };
}

describe("voice recording", () => {
  beforeEach(() => vi.stubGlobal("MediaRecorder", GravadorFalso));
  afterEach(() => vi.unstubAllGlobals());

  it("records in Opus and returns the audio when stopped", async () => {
    const { fluxo } = microfoneFalso();
    const gravacao = await startRecording(async () => fluxo);
    const audio = await gravacao.stop();
    expect(audio.type).toBe("audio/webm;codecs=opus");
    expect(audio.size).toBeGreaterThan(0);
  });

  it("closes the microphone when stopping and canceling", async () => {
    const parado = microfoneFalso();
    await (await startRecording(async () => parado.fluxo)).stop();
    expect(parado.trilha.stop).toHaveBeenCalled();

    const cancelado = microfoneFalso();
    (await startRecording(async () => cancelado.fluxo)).cancel();
    expect(cancelado.trilha.stop).toHaveBeenCalled();
  });
});
