import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useTransmissao } from "@/stores/transmissao";
import { PreviaLocal } from "./PreviaLocal";

const fluxo = { id: "tela-local" } as unknown as MediaStream;
vi.mock("@/lib/runtime", () => ({ fluxoDaMinhaTela: () => fluxo }));

// jsdom does not implement play/pause nor actual window focus.
const play = vi.fn(() => Promise.resolve());
const pause = vi.fn();
let temFoco = true;

beforeEach(() => {
  vi.clearAllMocks();
  temFoco = true;
  vi.spyOn(document, "hasFocus").mockImplementation(() => temFoco);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(play);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(pause);
  useTransmissao.setState({ compartilhando: true });
});

const desfocar = () => {
  temFoco = false;
  act(() => {
    window.dispatchEvent(new Event("blur"));
  });
};

const focar = () => {
  temFoco = true;
  act(() => {
    window.dispatchEvent(new Event("focus"));
  });
};

describe("prévia do próprio compartilhamento", () => {
  it("não aparece quando você não está compartilhando", () => {
    useTransmissao.setState({ compartilhando: false });
    render(<PreviaLocal />);
    expect(screen.queryByTestId("previa-local")).not.toBeInTheDocument();
  });

  it("mostra a imagem do que está sendo compartilhado", () => {
    render(<PreviaLocal />);
    const video = screen.getByTestId("previa-local").querySelector("video");
    expect(video?.srcObject).toBe(fluxo);
    expect(play).toHaveBeenCalled();
  });

  it("nunca reproduz o próprio som, que já está sendo enviado", () => {
    render(<PreviaLocal />);
    expect(screen.getByTestId("previa-local").querySelector("video")?.muted).toBe(true);
  });

  it("pausa a imagem quando a janela perde o foco", () => {
    render(<PreviaLocal />);
    desfocar();
    expect(pause).toHaveBeenCalled();
    expect(screen.getByTestId("previa-pausada")).toBeInTheDocument();
  });

  it("perder o foco não interrompe o compartilhamento", () => {
    render(<PreviaLocal />);
    desfocar();
    expect(useTransmissao.getState().compartilhando).toBe(true);
    expect(screen.getByTestId("previa-pausada")).toHaveTextContent(
      "você continua compartilhando",
    );
  });

  it("volta a exibir quando o foco retorna", () => {
    render(<PreviaLocal />);
    desfocar();
    play.mockClear();
    focar();
    expect(play).toHaveBeenCalled();
    expect(screen.queryByTestId("previa-pausada")).not.toBeInTheDocument();
  });

  it("nasce pausada se o app abrir em segundo plano", () => {
    temFoco = false;
    render(<PreviaLocal />);
    expect(screen.getByTestId("previa-pausada")).toBeInTheDocument();
    expect(play).not.toHaveBeenCalled();
  });
});
