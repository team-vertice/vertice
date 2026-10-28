import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useTransmissao } from "@/stores/transmissao";
import { SeletorDeTela } from "./SeletorDeTela";

vi.mock("@/lib/runtime", () => ({ iniciarTransmissao: vi.fn() }));
const runtime = await import("@/lib/runtime");

const abrir = () =>
  useTransmissao.getState().abrirSeletor({
    fontes: [
      { id: "tela:0", name: "Tela 1", kind: "screen", thumbnail: null, icon: null },
      { id: "janela:7", name: "Editor", kind: "window", thumbnail: null, icon: null },
    ],
    saidas: [{ id: "padrao", name: "Alto-falantes", isDefault: true }],
    audioDisponivel: true,
    audioExcluiProprio: true,
    modoDeAudio: "virtual-source",
  });

describe("SeletorDeTela", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    abrir();
  });

  it("só compartilha depois de escolher uma fonte", async () => {
    render(<SeletorDeTela />);
    expect(screen.getByTestId("confirmar-compartilhamento")).toBeDisabled();
    await userEvent.click(screen.getByTestId("fonte-tela:0"));
    await userEvent.click(screen.getByTestId("confirmar-compartilhamento"));
    expect(runtime.iniciarTransmissao).toHaveBeenCalledOnce();
  });

  it("a fonte escolhida sobrevive ao fechamento do seletor", async () => {
    render(<SeletorDeTela />);
    await userEvent.click(screen.getByTestId("fonte-tela:0"));
    await userEvent.click(screen.getByTestId("confirmar-compartilhamento"));
    // The transmission starts with the selector already off the screen and you still need to know
    // qual fonte foi escolhida.
    expect(useTransmissao.getState().seletorAberto).toBe(false);
    expect(useTransmissao.getState().fonteEscolhida).toBe("tela:0");
  });

  it("as abas separam telas de janelas", async () => {
    render(<SeletorDeTela />);
    expect(screen.queryByTestId("fonte-janela:7")).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId("aba-window"));
    expect(screen.getByTestId("fonte-janela:7")).toBeInTheDocument();
    expect(screen.queryByTestId("fonte-tela:0")).not.toBeInTheDocument();
  });

  it("trocar de aba descarta a fonte que não está mais visível", async () => {
    render(<SeletorDeTela />);
    await userEvent.click(screen.getByTestId("fonte-tela:0"));
    await userEvent.click(screen.getByTestId("aba-window"));
    expect(screen.getByTestId("confirmar-compartilhamento")).toBeDisabled();
  });

  it("a qualidade escolhida fica guardada para a próxima transmissão", async () => {
    render(<SeletorDeTela />);
    await userEvent.selectOptions(screen.getByTestId("resolucao"), "720");
    expect(useTransmissao.getState().qualidade.altura).toBe(720);
    expect(JSON.parse(localStorage.getItem("vertice-qualidade") ?? "{}").altura).toBe(720);
  });

  it("sem áudio do sistema não há saída para escolher", () => {
    useTransmissao.setState({ comAudio: false });
    render(<SeletorDeTela />);
    expect(screen.queryByTestId("saida-de-audio")).not.toBeInTheDocument();
  });
});
