import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAudio } from "@/stores/audio";
import { PainelDeAudio } from "./AudioPanel";

const turn = vi.hoisted(() => ({ tem: false }));
const trocas = vi.hoisted(() => ({ microfone: vi.fn(), saida: vi.fn(), modo: vi.fn() }));

vi.mock("@/lib/runtime", () => ({
  temTurn: () => turn.tem,
  diagnosticoDeAudio: () => ({ contexto: null, microfone: null, transmissao: null }),
  estadoDaProtecao: () => ({ cancelador: null, cancellationActive: false }),
  ajustarGanhoDoMicrofone: vi.fn(),
  ajustarSensibilidade: vi.fn(),
  ajustarVolumeGeral: vi.fn(),
  trocarPreferenciasDoMicrofone: vi.fn(),
  microphoneLevel: () => 0,
  trocarMicrofone: trocas.microfone,
  trocarSaida: trocas.saida,
  trocarModoDeSupressao: trocas.modo,
}));

const ancora = () => new DOMRect(10, 10, 40, 40);

describe("audio panel: connection status", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("and confirms when TURN is configured", () => {
    turn.tem = true;
    render(<PainelDeAudio ancora={ancora()} aoFechar={() => {}} />);
    expect(screen.getByTestId("situacao-do-turn")).toHaveTextContent(
      "TURN configurado",
    );
  });
});

describe("audio panel: devices", () => {
  const aparelhos = [
    // Chromium also lists pseudo-devices: the panel already has "Default".
    { kind: "audioinput", deviceId: "default", label: "Padrão - Microfone" },
    { kind: "audioinput", deviceId: "mic-usb", label: "Microfone USB" },
    { kind: "audioinput", deviceId: "mic-sem-nome", label: "" },
    { kind: "audiooutput", deviceId: "default", label: "Padrão - Alto-falantes" },
    { kind: "audiooutput", deviceId: "communications", label: "Comunicação" },
    { kind: "audiooutput", deviceId: "fone", label: "Fone" },
    { kind: "videoinput", deviceId: "cam", label: "Câmera" },
    // Virtual PC sound capture devices are not microphones.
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

  const open = async () => {
    render(<PainelDeAudio ancora={ancora()} aoFechar={() => {}} />);
    await act(async () => {});
  };
  const opcoes = (testId: string) =>
    [...screen.getByTestId<HTMLSelectElement>(testId).options].map((o) => o.textContent);

  it("list microphones and outputs, with system default first", async () => {
    await open();
    expect(opcoes("dispositivo-microfone")).toEqual([
      "Padrão do sistema",
      "Microfone USB",
      "Microfone 2",
    ]);
    expect(opcoes("dispositivo-saida")).toEqual(["Padrão do sistema", "Fone"]);
  });

  it("switches noise suppression between browser and off", async () => {
    useAudio.setState({ supressaoDeRuido: "web" });
    await open();
    fireEvent.click(screen.getByTestId("supressao-off"));
    expect(trocas.modo).toHaveBeenCalledWith("off");
  });

  it("choosing a device really changes", async () => {
    await open();
    fireEvent.change(screen.getByTestId("dispositivo-microfone"), {
      target: { value: "mic-usb" },
    });
    fireEvent.change(screen.getByTestId("dispositivo-saida"), {
      target: { value: "fone" },
    });
    expect(trocas.microfone).toHaveBeenCalledWith("mic-usb");
    expect(trocas.saida).toHaveBeenCalledWith("fone");
  });

  it("saved device that disappeared appears as the default", async () => {
    useAudio.setState({ microfoneId: "mic-desplugado" });
    await open();
    expect(screen.getByTestId<HTMLSelectElement>("dispositivo-microfone").value).toBe("");
  });

  it("comes with devices plugged in with the panel open", async () => {
    await open();
    aparelhos.push({ kind: "audiooutput", deviceId: "hdmi", label: "HDMI" });
    await act(async () => aoMudar?.());
    expect(opcoes("dispositivo-saida")).toContain("HDMI");
  });
});

describe("audio drawer", () => {
  afterEach(() => vi.useRealTimers());

  it("brings the call controls with the drawer and closes by the pull", () => {
    const fechar = vi.fn();
    render(
      <PainelDeAudio
        ancora={ancora()}
        aoFechar={fechar}
        controles={<button data-testid="controles-no-topo">controles</button>}
      />,
    );
    expect(screen.getByTestId("controles-no-topo")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("fechar-painel-de-audio"));
    expect(fechar).toHaveBeenCalledOnce();
  });

  it("animates out before unmounting", () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <PainelDeAudio ancora={ancora()} aoFechar={() => {}} />,
    );
    rerender(<PainelDeAudio ancora={null} aoFechar={() => {}} />);
    expect(screen.getByTestId("painel-de-audio")).toHaveClass("is-closing");

    act(() => vi.advanceTimersByTime(250));
    expect(screen.queryByTestId("painel-de-audio")).toBeNull();
  });

  it("closes with Escape", () => {
    const fechar = vi.fn();
    render(<PainelDeAudio ancora={ancora()} aoFechar={fechar} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(fechar).toHaveBeenCalledOnce();
  });
});
