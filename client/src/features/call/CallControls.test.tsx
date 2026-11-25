import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";
import { useStreaming } from "@/stores/streaming";
import { useCamera } from "@/stores/camera";
import { ControlesDaChamada } from "./CallControls";

vi.mock("@/lib/runtime", () => ({
  alternarMicrofone: vi.fn(),
  alternarSurdez: vi.fn(),
  toggleCamera: vi.fn(),
  sairDaSala: vi.fn(),
  stopStreaming: vi.fn(),
  startStreaming: vi.fn(),
  openScreenSelector: vi.fn(async () => true),
}));

const runtime = await import("@/lib/runtime");

const room = { code: "PATIO", name: "Pátio", description: "", icon: "⌁" };

describe("ControlesDaChamada", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAudio.setState({ mudo: true, surdo: false });
    useCall.setState({ situacao: "conectado", sala: room });
    useStreaming.setState({ compartilhando: false });
    useCamera.setState({ enabled: false, local: null, remoteStreams: {} });
  });

  it("the microphone button tells what will happen when clicked", async () => {
    render(<ControlesDaChamada ajustesAbertos={false} aoAlternarAjustes={() => {}} />);
    const botao = screen.getByTestId("botao-microfone");
    expect(botao).toHaveAccessibleName("Ligar microfone");
    await userEvent.click(botao);
    expect(runtime.alternarMicrofone).toHaveBeenCalledOnce();

    act(() => useAudio.setState({ mudo: false }));
    expect(screen.getByTestId("botao-microfone")).toHaveAccessibleName("Desligar microfone");
  });

  it("the gear is gone and a slim pull above the dock opens the drawer", async () => {
    const alternar = vi.fn();
    render(
      <ControlesDaChamada ajustesAbertos={false} aoAlternarAjustes={alternar} />,
    );
    expect(screen.queryByTestId("botao-ajustes-de-audio")).toBeNull();
    const puxador = screen.getByTestId("abrir-ajustes-de-audio");
    expect(puxador).toHaveAccessibleName("Ajustes de áudio");
    expect(puxador).toHaveClass("audio-drawer-pull");
    expect(puxador.querySelector("svg")).not.toBeNull();
    await userEvent.click(puxador);
    expect(alternar).toHaveBeenCalledOnce();
  });

  it("disables screen sharing and sound while the audio drawer is open", () => {
    const props = {
      aoAlternarAjustes: () => {},
      aoAlternarEfeitos: () => {},
    };
    const { rerender } = render(
      <ControlesDaChamada ajustesAbertos={false} {...props} />,
    );
    expect(screen.getByTestId("botao-tela")).toBeEnabled();
    expect(screen.getByTestId("botao-efeitos")).toBeEnabled();

    rerender(<ControlesDaChamada ajustesAbertos {...props} />);
    expect(screen.getByTestId("botao-tela")).toBeDisabled();
    expect(screen.getByTestId("botao-efeitos")).toBeDisabled();
  });

  it("shows the connection status in words", () => {
    useCall.setState({ situacao: "reconectando" });
    render(<ControlesDaChamada ajustesAbertos={false} aoAlternarAjustes={() => {}} />);
    expect(screen.getByTestId("situacao")).toHaveTextContent("Reconectando...");
    expect(screen.getByTestId("detalhe-da-situacao")).toHaveTextContent("microfone desligado");
  });

  it("without a room there is nothing to share and nowhere to leave", () => {
    useCall.setState({ sala: null });
    render(<ControlesDaChamada ajustesAbertos={false} aoAlternarAjustes={() => {}} />);
    expect(screen.getByTestId("botao-tela")).toBeDisabled();
    expect(screen.getByTestId("botao-sair")).toBeDisabled();
  });

  it("camera button toggles the local camera", async () => {
    render(<ControlesDaChamada ajustesAbertos={false} aoAlternarAjustes={() => {}} />);
    const camera = screen.getByTestId("botao-camera");
    expect(camera).toHaveAccessibleName("Ligar câmera");
    await userEvent.click(camera);
    expect(runtime.toggleCamera).toHaveBeenCalledOnce();

    act(() => useCamera.setState({ enabled: true }));
    expect(screen.getByTestId("botao-camera")).toHaveAccessibleName("Desligar câmera");
  });

  it("on mobile the screen sharing button is hidden", () => {
    const original = navigator.userAgent;
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Mobile",
    });
    try {
      render(<ControlesDaChamada ajustesAbertos={false} aoAlternarAjustes={() => {}} />);
      expect(screen.queryByTestId("botao-tela")).toBeNull();
      expect(screen.getByTestId("botao-camera")).toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value: original,
      });
    }
  });

  it("shows the screen button in the native Android app", () => {
    const original = navigator.userAgent;
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Mobile",
    });
    vi.stubGlobal("Capacitor", {
      isNativePlatform: () => true,
      getPlatform: () => "android",
      Plugins: {},
    });
    try {
      render(
        <ControlesDaChamada ajustesAbertos={false} aoAlternarAjustes={() => {}} />,
      );
      expect(screen.getByTestId("botao-tela")).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value: original,
      });
    }
  });

  it("sharing, the same button ends the stream", async () => {
    useStreaming.setState({ compartilhando: true });
    render(<ControlesDaChamada ajustesAbertos={false} aoAlternarAjustes={() => {}} />);
    await userEvent.click(screen.getByTestId("botao-tela"));
    expect(runtime.stopStreaming).toHaveBeenCalledOnce();
    expect(runtime.openScreenSelector).not.toHaveBeenCalled();
  });

  it("in the browser the selector is the native one, and the stream starts directly", async () => {
    render(<ControlesDaChamada ajustesAbertos={false} aoAlternarAjustes={() => {}} />);
    await userEvent.click(screen.getByTestId("botao-tela"));
    expect(runtime.openScreenSelector).toHaveBeenCalledOnce();
    expect(runtime.startStreaming).toHaveBeenCalledOnce();
  });
});
