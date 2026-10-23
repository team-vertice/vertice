import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCargos } from "@/stores/cargos";
import { useChamada } from "@/stores/chamada";
import type { Perfil } from "@/types/cargos";
import { GerenciadorDeCargos } from "./GerenciadorDeCargos";

vi.mock("@/lib/cargos/cliente", () => ({
  listarCargos: vi.fn(),
  listarMembros: vi.fn(),
  criarCargo: vi.fn(),
  editarCargo: vi.fn(),
  removerCargo: vi.fn(),
  reordenarCargos: vi.fn(),
  atribuirCargo: vi.fn(),
  retirarCargo: vi.fn(),
}));

const runtime = await import("@/lib/cargos/cliente");

const perfilDono: Perfil = {
  id: "conta-dono",
  usuario: "dono",
  email: null,
  dono: true,
  convidado: false,
  cargos: [],
  permissoes: ["administrador"],
};

const perfilMembro: Perfil = {
  id: "conta-membro",
  usuario: "marina",
  email: null,
  dono: false,
  convidado: false,
  cargos: [],
  permissoes: ["moderar_chat"],
};

const admin = {
  id: "administrador",
  nome: "Administrador",
  cor: "#ef806b",
  posicao: 80,
  permissoes: ["administrador" as const],
  sistema: true,
};
const membro = {
  id: "membro",
  nome: "Membro",
  cor: "#c7f277",
  posicao: 10,
  permissoes: [],
  sistema: true,
};

describe("GerenciadorDeCargos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCargos.getState().limpar();
    useChamada.setState({
      modo: "servidor",
      autenticado: true,
      perfil: perfilDono,
    });
    useCargos.setState({
      cargos: [admin, membro],
      membros: [],
      meuCargoMaximo: 1000,
      selecionadoId: admin.id,
    });
  });

  it("mostra o Dono e cria um cargo novo", async () => {
    render(<GerenciadorDeCargos aberto aoFechar={() => {}} />);
    expect(screen.getByTestId("modal-cargos")).toBeInTheDocument();
    expect(screen.getByText("Dono")).toBeInTheDocument();

    await userEvent.click(screen.getByTestId("cargo-novo"));
    await userEvent.type(screen.getByTestId("cargo-nome"), "DJ");
    await userEvent.click(screen.getByTestId("cargo-salvar"));
    expect(runtime.criarCargo).toHaveBeenCalledWith(
      "DJ",
      "#c7f277",
      expect.any(Array),
    );
  });

  it("quem não gerencia cargos não abre a tela", () => {
    useChamada.setState({ perfil: perfilMembro });
    render(<GerenciadorDeCargos aberto aoFechar={() => {}} />);
    expect(screen.queryByTestId("modal-cargos")).not.toBeInTheDocument();
  });

  it("cargo no próprio nível aparece travado para edição", async () => {
    useChamada.setState({
      perfil: { ...perfilDono, dono: false, permissoes: ["gerenciar_cargos"] },
    });
    useCargos.setState({ meuCargoMaximo: 80 });
    render(<GerenciadorDeCargos aberto aoFechar={() => {}} />);
    expect(screen.getByTestId("cargo-sem-permissao")).toBeInTheDocument();
    expect(screen.getByTestId("cargo-nome")).toBeDisabled();
  });

  it("a aba Membros pede a lista ao abrir", async () => {
    render(<GerenciadorDeCargos aberto aoFechar={() => {}} />);
    await userEvent.click(screen.getByTestId("aba-membros"));
    expect(runtime.listarMembros).toHaveBeenCalled();
  });
});
