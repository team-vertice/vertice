import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useChamada } from "@/stores/chamada";
import type { SalaResumo } from "@/types/signaling";
import { BarraLateral } from "./BarraLateral";

vi.mock("@/lib/runtime", () => ({ entrarNaSala: vi.fn() }));
vi.mock("@/lib/chat/cliente", () => ({ abrirSalaDeTexto: vi.fn(), espiarChat: vi.fn() }));
vi.mock("@/features/call/MedidorDePing", () => ({ MedidorDePing: () => null }));
const runtime = await import("@/lib/runtime");
const cliente = await import("@/lib/chat/cliente");

const pessoa = (id: string, name: string, extra = {}) => ({
  id,
  name,
  account: false,
  muted: false,
  screenSharing: false,
  deafened: false,
  ...extra,
});
const salas: SalaResumo[] = [
  {
    code: "PATIO",
    name: "Pátio",
    description: "",
    icon: "⌁",
    count: 3,
    gerenciar: true,
    participantes: [
      pessoa("1", "ana"),
      pessoa("2", "bia", { muted: true }),
      pessoa("3", "caio", { deafened: true, muted: true, screenSharing: true }),
    ],
  },
  { code: "ESTUDIO", name: "Estúdio", description: "", icon: "◐", count: 0, participantes: [] },
  { code: "COFRE", name: "Cofre", description: "", icon: "🔒", count: 2, protegida: true, participantes: [] },
  {
    code: "MURAL",
    name: "Mural",
    description: "",
    icon: "✎",
    tipo: "texto",
    count: 0,
    participantes: [],
  },
];

const montar = (aoGerenciarSala: (codigo: string) => void = () => {}) =>
  render(
    <BarraLateral
      aoAbrirConta={() => {}}
      aoCriarSala={() => {}}
      aoGerenciarSala={aoGerenciarSala}
    />,
  );

describe("lista de salas com participantes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useChamada.setState({ salas, sala: null, nome: "ana", meuId: "1" });
  });

  it("cada sala lista quem está nela, com o estado de cada um", () => {
    montar();
    const lista = screen.getByTestId("participantes-PATIO");
    expect(within(lista).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      expect.stringContaining("ana"),
      expect.stringContaining("bia"),
      expect.stringContaining("caio"),
    ]);
    expect(within(lista).getByText("(você)")).toBeInTheDocument();
    expect(screen.getByTestId("participante-PATIO-2")).toHaveAttribute("data-estado", "mudo");
    expect(screen.getByTestId("participante-PATIO-3")).toHaveAttribute("data-estado", "surdo transmitindo");
    expect(screen.getByTestId("participante-PATIO-1")).toHaveAttribute("data-estado", "");
    expect(screen.queryByTestId("participantes-ESTUDIO")).toBeNull();
  });

  it("sala de texto é canal: sem participantes e sem ícone de ler de fora", () => {
    montar();
    expect(screen.queryByTestId("participantes-MURAL")).toBeNull();
    expect(screen.queryByTestId("chat-da-sala-MURAL")).toBeNull();
  });

  it("clicar na sala de texto abre o canal, sem entrar na chamada", () => {
    montar();
    fireEvent.click(screen.getByTestId("sala-MURAL"));
    expect(cliente.abrirSalaDeTexto).toHaveBeenCalledWith("MURAL");
    expect(runtime.entrarNaSala).not.toHaveBeenCalled();
  });

  it("sala com senha: só a quantidade, sem lista e sem ícone do chat", () => {
    montar();
    expect(screen.getByTestId("sala-COFRE")).toHaveTextContent("2");
    expect(screen.queryByTestId("participantes-COFRE")).toBeNull();
    expect(screen.queryByTestId("chat-da-sala-COFRE")).toBeNull();
  });

  it("o ícone abre o chat da sala sem entrar nela", () => {
    montar();
    fireEvent.click(screen.getByTestId("chat-da-sala-ESTUDIO"));
    expect(cliente.espiarChat).toHaveBeenCalledWith("ESTUDIO");
    expect(runtime.entrarNaSala).not.toHaveBeenCalled();
  });

  it("a engrenagem de permissões só aparece em sala gerenciável", () => {
    const aoGerenciarSala = vi.fn();
    montar(aoGerenciarSala);
    expect(screen.queryByTestId("permissoes-da-sala-ESTUDIO")).toBeNull();
    fireEvent.click(screen.getByTestId("permissoes-da-sala-PATIO"));
    expect(aoGerenciarSala).toHaveBeenCalledWith("PATIO");
    expect(runtime.entrarNaSala).not.toHaveBeenCalled();
  });

  it("clicar na sala continua entrando", () => {
    montar();
    fireEvent.click(screen.getByTestId("sala-PATIO"));
    expect(runtime.entrarNaSala).toHaveBeenCalledWith("PATIO");
    expect(cliente.espiarChat).not.toHaveBeenCalled();
  });

  it("o botão de recolher fica na linha da sala, não dentro da lista", () => {
    montar();
    const linha = screen.getByTestId("recolher-participantes-PATIO").closest(".room-row");
    expect(linha).not.toBeNull();
    expect(linha).toContainElement(screen.getByTestId("sala-PATIO"));
    expect(screen.getByTestId("participantes-PATIO").closest(".room-row")).toBeNull();
  });

  it("recolher a lista de participantes esconde só ela, e a sala segue clicável", () => {
    montar();
    fireEvent.click(screen.getByTestId("recolher-participantes-PATIO"));
    expect(screen.queryByTestId("participantes-PATIO")).toBeNull();
    expect(screen.getByTestId("recolher-participantes-PATIO")).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByTestId("sala-PATIO"));
    expect(runtime.entrarNaSala).toHaveBeenCalledWith("PATIO");
  });

  it("expandir de novo mostra a lista, e o estado fica guardado no navegador", () => {
    montar();
    fireEvent.click(screen.getByTestId("recolher-participantes-PATIO"));
    fireEvent.click(screen.getByTestId("recolher-participantes-PATIO"));
    expect(screen.getByTestId("participantes-PATIO")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("recolher-participantes-PATIO"));
    expect(JSON.parse(localStorage.getItem("vertice-participantes-recolhidos") ?? "[]")).toEqual(["PATIO"]);
  });

  it("a escolha sobrevive a remontar a barra (recarregar a página)", () => {
    localStorage.setItem("vertice-participantes-recolhidos", JSON.stringify(["PATIO"]));
    montar();
    expect(screen.queryByTestId("participantes-PATIO")).toBeNull();
  });
});
