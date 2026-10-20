import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";
import { useEfeitos } from "@/stores/efeitos";
import { PainelDeEfeitos } from "./PainelDeEfeitos";

const cliente = vi.hoisted(() => ({
  tocarEfeito: vi.fn(),
  removerEfeito: vi.fn(),
  criarEfeito: vi.fn(),
}));
vi.mock("@/lib/efeitos/cliente", () => cliente);

const ancora = new DOMRect(10, 10, 40, 40);
const efeito = (id: string, texto: string) => ({
  id,
  texto,
  icone: "👏",
  autor: "ana",
  mime: "audio/webm",
  criadoEm: 1,
});

describe("painel de efeitos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useEfeitos.setState({ lista: [], carregada: true, tocando: {} });
    useChamada.setState({ sala: { code: "X", name: "x", description: "", icon: "" } });
  });

  it("fechado, não renderiza nada", () => {
    render(<PainelDeEfeitos ancora={null} aoFechar={() => {}} />);
    expect(screen.queryByTestId("painel-de-efeitos")).toBeNull();
  });

  it("mostra a lista e toca o efeito clicado", () => {
    useEfeitos.setState({ lista: [efeito("a", "Aplausos"), efeito("b", "Buzina")] });
    render(<PainelDeEfeitos ancora={ancora} aoFechar={() => {}} />);
    expect(screen.getByText("Aplausos")).toBeTruthy();
    fireEvent.click(screen.getByTestId("efeito-b"));
    expect(cliente.tocarEfeito).toHaveBeenCalledWith("b");
  });

  it("a grade tem altura máxima com rolagem", () => {
    useEfeitos.setState({ lista: [efeito("a", "Aplausos")] });
    render(<PainelDeEfeitos ancora={ancora} aoFechar={() => {}} />);
    expect(screen.getByTestId("efeitos-grade").className).toContain("efeitos-grade");
  });

  it("remove só depois de confirmar", () => {
    useEfeitos.setState({ lista: [efeito("a", "Aplausos")] });
    const confirmar = vi.spyOn(window, "confirm");
    render(<PainelDeEfeitos ancora={ancora} aoFechar={() => {}} />);
    confirmar.mockReturnValueOnce(false);
    fireEvent.click(screen.getByTestId("remover-efeito-a"));
    expect(cliente.removerEfeito).not.toHaveBeenCalled();
    confirmar.mockReturnValueOnce(true);
    fireEvent.click(screen.getByTestId("remover-efeito-a"));
    expect(cliente.removerEfeito).toHaveBeenCalledWith("a");
  });

  it("sem sala, os efeitos ficam desabilitados", () => {
    useChamada.setState({ sala: null });
    useEfeitos.setState({ lista: [efeito("a", "Aplausos")] });
    render(<PainelDeEfeitos ancora={ancora} aoFechar={() => {}} />);
    expect((screen.getByTestId("efeito-a") as HTMLButtonElement).disabled).toBe(true);
  });

  it("'+ Novo' abre o formulário e salvar exige texto e áudio", () => {
    render(<PainelDeEfeitos ancora={ancora} aoFechar={() => {}} />);
    fireEvent.click(screen.getByTestId("efeito-novo"));
    expect(screen.getByTestId("efeitos-novo")).toBeTruthy();
    expect((screen.getByTestId("efeito-salvar") as HTMLButtonElement).disabled).toBe(true);
  });

  it("o controle de volume ajusta e guarda o volume local dos efeitos", () => {
    render(<PainelDeEfeitos ancora={ancora} aoFechar={() => {}} />);
    fireEvent.change(screen.getByTestId("volume-efeitos"), { target: { value: "40" } });
    expect(useAudio.getState().volumeDosEfeitos).toBeCloseTo(0.4);
    expect(screen.getByTestId("valor-volume-efeitos").textContent).toBe("40%");
  });

  it("surdo não usa os efeitos", () => {
    useAudio.setState({ surdo: true });
    useEfeitos.setState({ lista: [efeito("a", "Aplausos")] });
    render(<PainelDeEfeitos ancora={ancora} aoFechar={() => {}} />);
    expect((screen.getByTestId("efeito-a") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("efeitos-surdo")).toBeTruthy();
    useAudio.setState({ surdo: false });
  });
});
