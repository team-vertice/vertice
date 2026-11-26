import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { version } from "../../../../package.json";
import { BarraDeTitulo } from "./TitleBar";

const room = { code: "PATIO", name: "Pátio", description: "", icon: "⌁" };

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

describe("desktop title bar", () => {
  beforeEach(() => useCall.setState({ room: null }));
  afterEach(() => {
    delete (window as { vertice?: unknown }).vertice;
    document.body.classList.remove("com-barra-de-titulo");
  });

  it("does not appear in the browser", () => {
    render(<BarraDeTitulo />);
    expect(screen.queryByTestId("barra-de-titulo")).toBeNull();
    expect(document.body.classList.contains("com-barra-de-titulo")).toBe(false);
  });

  it("shows the app and, within a room, its name", () => {
    ponteFalsa();
    render(<BarraDeTitulo />);
    const barra = screen.getByTestId("barra-de-titulo");
    expect(barra).toHaveTextContent("Vértice");
    expect(screen.getByTestId("titulo-versao")).toHaveTextContent(`v${version}`);
    expect(screen.queryByTestId("titulo-da-janela-sala")).toBeNull();
    act(() => useCall.setState({ room: room }));
    expect(screen.getByTestId("titulo-da-janela-sala")).toHaveTextContent("Pátio");
    // Reserve space: the rest of the app drops down to avoid being under the bar.
    expect(document.body.classList.contains("com-barra-de-titulo")).toBe(true);
  });

  it("buttons minimize, maximize and close; double click maximize", () => {
    const { janela: window } = ponteFalsa();
    render(<BarraDeTitulo />);
    fireEvent.click(screen.getByRole("button", { name: "Minimizar" }));
    fireEvent.click(screen.getByRole("button", { name: "Maximizar" }));
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    fireEvent.doubleClick(screen.getByTestId("barra-de-titulo-arraste"));
    expect(window.minimizar).toHaveBeenCalledTimes(1);
    expect(window.alternarMaximizar).toHaveBeenCalledTimes(2);
    expect(window.fechar).toHaveBeenCalledTimes(1);
  });

  it("maximized, the button becomes restore", async () => {
    const { maximizar } = ponteFalsa();
    render(<BarraDeTitulo />);
    await act(async () => {});
    act(() => maximizar(true));
    expect(screen.getByRole("button", { name: "Restaurar" })).toBeInTheDocument();
    act(() => maximizar(false));
    expect(screen.getByRole("button", { name: "Maximizar" })).toBeInTheDocument();
  });
});
