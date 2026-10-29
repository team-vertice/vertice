import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { comecarGravacao } from "./recorder";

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

describe("gravação de voz", () => {
  beforeEach(() => vi.stubGlobal("MediaRecorder", GravadorFalso));
  afterEach(() => vi.unstubAllGlobals());

  it("grava em Opus e devolve o áudio ao parar", async () => {
    const { fluxo } = microfoneFalso();
    const gravacao = await comecarGravacao(async () => fluxo);
    const audio = await gravacao.parar();
    expect(audio.type).toBe("audio/webm;codecs=opus");
    expect(audio.size).toBeGreaterThan(0);
  });

  it("fecha o microfone ao parar e ao cancelar", async () => {
    const parado = microfoneFalso();
    await (await comecarGravacao(async () => parado.fluxo)).parar();
    expect(parado.trilha.stop).toHaveBeenCalled();

    const cancelado = microfoneFalso();
    (await comecarGravacao(async () => cancelado.fluxo)).cancelar();
    expect(cancelado.trilha.stop).toHaveBeenCalled();
  });
});
