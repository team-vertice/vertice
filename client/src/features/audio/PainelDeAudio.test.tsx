import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAudio } from "@/stores/audio";
import { PainelDeAudio } from "./PainelDeAudio";

const turn = vi.hoisted(() => ({ tem: false }));
const trocas = vi.hoisted(() => ({ microfone: vi.fn(), saida: vi.fn() }));

vi.mock("@/lib/runtime", () => ({
  temTurn: () => turn.tem,
  diagnosticoDeAudio: () => ({ contexto: null, microfone: null, transmissao: null }),
  estadoDaProtecao: () => ({ cancelador: null, cancelamentoAtivo: false }),
  ajustarGanhoDoMicrofone: vi.fn(),
  ajustarSensibilidade: vi.fn(),
  ajustarVolumeGeral: vi.fn(),
  trocarPreferenciasDoMicrofone: vi.fn(),
  nivelDoMicrofone: () => 0,
  trocarMicrofone: trocas.microfone,
  trocarSaida: trocas.saida,
}));

const ancora = () => new DOMRect(10, 10, 40, 40);

describe("painel de áudio: situação da conexão", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("avisa quando há só STUN, que é o que falha entre redes restritas", () => {
    turn.tem = false;
    render(<PainelDeAudio ancora={ancora()} aoFechar={() => {}} />);
    expect(screen.getByTestId("situacao-do-turn")).toHaveTextContent("Só STUN");
  });

  it("e confirma quando há TURN configurado", () => {
    turn.tem = true;
    render(<PainelDeAudio ancora={ancora()} aoFechar={() => {}} />);
    expect(screen.getByTestId("situacao-do-turn")).toHaveTextContent(
      "TURN configurado",
    );
  });
});

describe("painel de áudio: dispositivos", () => {
  const aparelhos = [
    // O Chromium lista também pseudo-aparelhos: o painel já tem "Padrão".
    { kind: "audioinput", deviceId: "default", label: "Padrão - Microfone" },
    { kind: "audioinput", deviceId: "mic-usb", label: "Microfone USB" },
    { kind: "audioinput", deviceId: "mic-sem-nome", label: "" },
    { kind: "audiooutput", deviceId: "default", label: "Padrão - Alto-falantes" },
    { kind: "audiooutput", deviceId: "communications", label: "Comunicação" },
    { kind: "audiooutput", deviceId: "fone", label: "Fone" },
    { kind: "videoinput", deviceId: "cam", label: "Câmera" },
    // Os aparelhos virtuais da captura do som do PC não são microfone.
    { kind: "audioinput", deviceId: "virtual", label: "Vertice-audio-do-sistema" },
    { kind: "audiooutput", deviceId: "mix", label: "Vertice-mix" },
  ];
  let aoMudar: (() => void) | null = null;

  beforeEach(() => {
    trocas.microfone.mockReset();
    trocas.saida.mockReset();
    useAudio.setState({ microfoneId: "", saidaId: "" });
    vi.stubGlobal("navigator", {
      ...navigator,
      mediaDevices: {
        enumerateDevices: vi.fn().mockResolvedValue(aparelhos),
        addEventListener: (_: string, f: () => void) => (aoMudar = f),
        removeEventListener: () => (aoMudar = null),
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const abrir = async () => {
    render(<PainelDeAudio ancora={ancora()} aoFechar={() => {}} />);
    await act(async () => {});
  };
  const opcoes = (testId: string) =>
    [...screen.getByTestId<HTMLSelectElement>(testId).options].map((o) => o.textContent);

  it("lista microfones e saídas, com o padrão do sistema primeiro", async () => {
    await abrir();
    expect(opcoes("dispositivo-microfone")).toEqual([
      "Padrão do sistema",
      "Microfone USB",
      "Microfone 2",
    ]);
    expect(opcoes("dispositivo-saida")).toEqual(["Padrão do sistema", "Fone"]);
  });

  it("escolher um aparelho troca de verdade", async () => {
    await abrir();
    fireEvent.change(screen.getByTestId("dispositivo-microfone"), {
      target: { value: "mic-usb" },
    });
    fireEvent.change(screen.getByTestId("dispositivo-saida"), {
      target: { value: "fone" },
    });
    expect(trocas.microfone).toHaveBeenCalledWith("mic-usb");
    expect(trocas.saida).toHaveBeenCalledWith("fone");
  });

  it("aparelho guardado que sumiu aparece como o padrão", async () => {
    useAudio.setState({ microfoneId: "mic-desplugado" });
    await abrir();
    expect(screen.getByTestId<HTMLSelectElement>("dispositivo-microfone").value).toBe("");
  });

  it("acompanha aparelhos plugados com o painel aberto", async () => {
    await abrir();
    aparelhos.push({ kind: "audiooutput", deviceId: "hdmi", label: "HDMI" });
    await act(async () => aoMudar?.());
    expect(opcoes("dispositivo-saida")).toContain("HDMI");
  });
});
