import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";
import { useTransmissao } from "@/stores/transmissao";
import { ControlesDaChamada } from "./ControlesDaChamada";

vi.mock("@/lib/runtime", () => ({
  alternarMicrofone: vi.fn(),
  alternarSurdez: vi.fn(),
  sairDaSala: vi.fn(),
  pararTransmissao: vi.fn(),
  iniciarTransmissao: vi.fn(),
  abrirSeletorDeTela: vi.fn(async () => true),
}));

const runtime = await import("@/lib/runtime");

const sala = { code: "PATIO", name: "Pátio", description: "", icon: "⌁" };

describe("ControlesDaChamada", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAudio.setState({ mudo: true, surdo: false });
    useChamada.setState({ situacao: "conectado", sala });
    useTransmissao.setState({ compartilhando: false });
  });

  it("o botão do microfone diz o que vai acontecer ao ser clicado", async () => {
    render(<ControlesDaChamada ajustesAbertos={false} aoAlternarAjustes={() => {}} />);
    const botao = screen.getByTestId("botao-microfone");
    expect(botao).toHaveAccessibleName("Ligar microfone");
    await userEvent.click(botao);
    expect(runtime.alternarMicrofone).toHaveBeenCalledOnce();

    act(() => useAudio.setState({ mudo: false }));
    expect(screen.getByTestId("botao-microfone")).toHaveAccessibleName("Desligar microfone");
  });

  it("mostra a situação da conexão em palavras", () => {
    useChamada.setState({ situacao: "reconectando" });
    render(<ControlesDaChamada ajustesAbertos={false} aoAlternarAjustes={() => {}} />);
    expect(screen.getByTestId("situacao")).toHaveTextContent("Reconectando...");
    expect(screen.getByTestId("detalhe-da-situacao")).toHaveTextContent("microfone desligado");
  });

  it("sem sala não há o que compartilhar nem de onde sair", () => {
    useChamada.setState({ sala: null });
    render(<ControlesDaChamada ajustesAbertos={false} aoAlternarAjustes={() => {}} />);
    expect(screen.getByTestId("botao-tela")).toBeDisabled();
    expect(screen.getByTestId("botao-sair")).toBeDisabled();
  });

  it("compartilhando, o mesmo botão encerra a transmissão", async () => {
    useTransmissao.setState({ compartilhando: true });
    render(<ControlesDaChamada ajustesAbertos={false} aoAlternarAjustes={() => {}} />);
    await userEvent.click(screen.getByTestId("botao-tela"));
    expect(runtime.pararTransmissao).toHaveBeenCalledOnce();
    expect(runtime.abrirSeletorDeTela).not.toHaveBeenCalled();
  });

  it("no navegador o seletor é o nativo, e a transmissão começa direto", async () => {
    render(<ControlesDaChamada ajustesAbertos={false} aoAlternarAjustes={() => {}} />);
    await userEvent.click(screen.getByTestId("botao-tela"));
    expect(runtime.abrirSeletorDeTela).toHaveBeenCalledOnce();
    expect(runtime.iniciarTransmissao).toHaveBeenCalledOnce();
  });
});
