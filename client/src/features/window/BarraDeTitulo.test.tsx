import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useChamada } from "@/stores/chamada";
import { BarraDeTitulo } from "./BarraDeTitulo";

const sala = { code: "PATIO", name: "Pátio", description: "", icon: "⌁" };

function ponteFalsa() {
  let avisarMaximizada: (maximizada: boolean) => void = () => {};
  const appWindow = {
    minimizar: vi.fn(),
    alternarMaximizar: vi.fn(),
    fechar: vi.fn(),
    maximizada: vi.fn(async () => false),
    aoMudarMaximizada: (f: (m: boolean) => void) => ((avisarMaximizada = f), () => {}),
  };
  (window as { vertice?: unknown }).vertice = { desktop: true, platform: "linux", janela: appWindow };
  return { janela: appWindow, maximizar: (m: boolean) => avisarMaximizada(m) };
}

describe("barra de título do desktop", () => {
  beforeEach(() => useChamada.setState({ sala: null }));
  afterEach(() => {
    delete (window as { vertice?: unknown }).vertice;
    document.body.classList.remove("com-barra-de-titulo");
  });

  it("no navegador não aparece", () => {
    render(<BarraDeTitulo />);
    expect(screen.queryByTestId("barra-de-titulo")).toBeNull();
    expect(document.body.classList.contains("com-barra-de-titulo")).toBe(false);
  });

  it("mostra o app e, dentro de uma sala, o nome dela", () => {
    ponteFalsa();
    render(<BarraDeTitulo />);
    const barra = screen.getByTestId("barra-de-titulo");
    expect(barra).toHaveTextContent("Vértice");
    expect(screen.queryByTestId("titulo-da-janela-sala")).toBeNull();
    act(() => useChamada.setState({ sala }));
    expect(screen.getByTestId("titulo-da-janela-sala")).toHaveTextContent("Pátio");
    // Reserve space: the rest of the app drops down to avoid being under the bar.
    expect(document.body.classList.contains("com-barra-de-titulo")).toBe(true);
  });

  it("os botões minimizam, maximizam e fecham; clique duplo maximiza", () => {
    const { janela } = ponteFalsa();
    render(<BarraDeTitulo />);
    fireEvent.click(screen.getByRole("button", { name: "Minimizar" }));
    fireEvent.click(screen.getByRole("button", { name: "Maximizar" }));
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    fireEvent.doubleClick(screen.getByTestId("barra-de-titulo-arraste"));
    expect(janela.minimizar).toHaveBeenCalledTimes(1);
    expect(janela.alternarMaximizar).toHaveBeenCalledTimes(2);
    expect(janela.fechar).toHaveBeenCalledTimes(1);
  });

  it("maximizada, o botão vira restaurar", async () => {
    const { maximizar } = ponteFalsa();
    render(<BarraDeTitulo />);
    await act(async () => {});
    act(() => maximizar(true));
    expect(screen.getByRole("button", { name: "Restaurar" })).toBeInTheDocument();
    act(() => maximizar(false));
    expect(screen.getByRole("button", { name: "Maximizar" })).toBeInTheDocument();
  });
});
