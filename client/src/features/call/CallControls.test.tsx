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
  alternarCamera: vi.fn(),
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
    useCamera.setState({ ligada: false, local: null, remotas: {} });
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
    expect(runtime.alternarCamera).toHaveBeenCalledOnce();

    act(() => useCamera.setState({ ligada: true }));
    expect(screen.getByTestId("botao-camera")).toHaveAccessibleName("Desligar câmera");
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
