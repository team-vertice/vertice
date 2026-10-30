import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCargos } from "@/stores/roles";
import { useCall } from "@/stores/call";
import type { Perfil } from "@/types/roles";
import { GerenciadorDeCargos } from "./RoleManager";

vi.mock("@/lib/roles/client", () => ({
  listarCargos: vi.fn(),
  listarMembros: vi.fn(),
  criarCargo: vi.fn(),
  editarCargo: vi.fn(),
  removerCargo: vi.fn(),
  reordenarCargos: vi.fn(),
  atribuirCargo: vi.fn(),
  retirarCargo: vi.fn(),
}));

const runtime = await import("@/lib/roles/client");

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
    useCall.setState({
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

  it("shows the Owner and creates a new role", async () => {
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

  it("those who don't manage roles don't open the screen", () => {
    useCall.setState({ perfil: perfilMembro });
    render(<GerenciadorDeCargos aberto aoFechar={() => {}} />);
    expect(screen.queryByTestId("modal-cargos")).not.toBeInTheDocument();
  });

  it("scrolling on the level appears locked for editing", async () => {
    useCall.setState({
      perfil: { ...perfilDono, dono: false, permissoes: ["gerenciar_cargos"] },
    });
    useCargos.setState({ meuCargoMaximo: 80 });
    render(<GerenciadorDeCargos aberto aoFechar={() => {}} />);
    expect(screen.getByTestId("cargo-sem-permissao")).toBeInTheDocument();
    expect(screen.getByTestId("cargo-nome")).toBeDisabled();
  });

  it("the Members tab asks for the list when opening", async () => {
    render(<GerenciadorDeCargos aberto aoFechar={() => {}} />);
    await userEvent.click(screen.getByTestId("aba-membros"));
    expect(runtime.listarMembros).toHaveBeenCalled();
  });
});
