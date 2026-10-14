import { beforeEach, describe, expect, it, vi } from "vitest";
import { ARMAZENAMENTO, PADROES } from "@/config";
import { useAudio } from "./audio";

describe("store de áudio", () => {
  beforeEach(() => {
    useAudio.setState({ volumes: {}, volumeGeral: 1, ganhoDoMicrofone: 1 });
    localStorage.clear();
  });

  it("devolve o padrão para quem nunca teve o volume ajustado", () => {
    expect(useAudio.getState().volumesDe("marina")).toEqual(PADROES.volumes);
  });

  it("guarda o volume por nome, para sobreviver à troca de id", () => {
    useAudio.getState().ajustarVolume("marina", { voz: 0.4 });
    expect(useAudio.getState().volumesDe("marina").voz).toBe(0.4);
    expect(JSON.parse(localStorage.getItem(ARMAZENAMENTO.volumes) ?? "{}")).toEqual({
      marina: { ...PADROES.volumes, voz: 0.4 },
    });
  });

  it("silenciar não apaga o volume escolhido", () => {
    useAudio.getState().ajustarVolume("ana", { voz: 1.6 });
    useAudio.getState().ajustarVolume("ana", { silenciado: true });
    expect(useAudio.getState().volumesDe("ana")).toMatchObject({
      voz: 1.6,
      silenciado: true,
    });
  });

  it("persiste o volume geral como número legível", () => {
    useAudio.getState().definirVolumeGeral(1.5);
    expect(localStorage.getItem(ARMAZENAMENTO.volumeGeral)).toBe("1.5");
  });
});

describe("sensibilidade do microfone", () => {
  beforeEach(() => localStorage.clear());

  it("é guardada como amplitude, e não como posição do controle", () => {
    useAudio.getState().definirSensibilidade(0.12);
    expect(localStorage.getItem(ARMAZENAMENTO.sensibilidade)).toBe("0.12");
  });

  it("converte o valor cru que uma versão anterior gravou", async () => {
    // 10 como amplitude manteria o microfone fechado para sempre.
    localStorage.setItem(ARMAZENAMENTO.sensibilidade, "10");
    vi.resetModules();
    const { useAudio: recarregada } = await import("./audio");
    expect(recarregada.getState().sensibilidade).toBeCloseTo(0.1);
  });

  it("nunca ultrapassa o máximo possível de amplitude", async () => {
    localStorage.setItem(ARMAZENAMENTO.sensibilidade, "5000");
    vi.resetModules();
    const { useAudio: recarregada } = await import("./audio");
    expect(recarregada.getState().sensibilidade).toBeLessThanOrEqual(1);
  });
});

describe("dispositivos de áudio", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });

  it("começa no padrão do sistema", () => {
    expect(useAudio.getState().microfoneId).toBe("");
    expect(useAudio.getState().saidaId).toBe("");
  });

  it("guarda as escolhas e as lê de volta ao abrir", async () => {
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

  it("voltar ao padrão apaga a escolha guardada", () => {
    useAudio.getState().definirSaidaId("fone");
    useAudio.getState().definirSaidaId("");
    expect(localStorage.getItem(ARMAZENAMENTO.saidaId)).toBeNull();
  });
});
