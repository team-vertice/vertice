import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useRoles } from "@/stores/roles";
import { useCall } from "@/stores/call";
import type { Profile } from "@/types/roles";
import { GerenciadorDeCargos } from "./RoleManager";

vi.mock("@/lib/roles/client", () => ({
  listRoles: vi.fn(),
  listMembers: vi.fn(),
  createRole: vi.fn(),
  editRole: vi.fn(),
  removeRole: vi.fn(),
  reorderRoles: vi.fn(),
  assignRole: vi.fn(),
  removeRoleFrom: vi.fn(),
}));

const runtime = await import("@/lib/roles/client");

const perfilDono: Profile = {
  id: "conta-dono",
  usuario: "dono",
  email: null,
  dono: true,
  convidado: false,
  cargos: [],
  permissoes: ["administrador"],
};

const perfilMembro: Profile = {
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
  name: "Administrador",
  color: "#ef806b",
  position: 80,
  permissions: ["administrador" as const],
  system: true,
};
const member = {
  id: "membro",
  name: "Membro",
  color: "#c7f277",
  position: 10,
  permissions: [],
  system: true,
};

describe("GerenciadorDeCargos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRoles.getState().limpar();
    useCall.setState({
      modo: "servidor",
      autenticado: true,
      perfil: perfilDono,
    });
    useRoles.setState({
      cargos: [admin, member],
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
    expect(runtime.createRole).toHaveBeenCalledWith(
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
    useRoles.setState({ meuCargoMaximo: 80 });
    render(<GerenciadorDeCargos aberto aoFechar={() => {}} />);
    expect(screen.getByTestId("cargo-sem-permissao")).toBeInTheDocument();
    expect(screen.getByTestId("cargo-nome")).toBeDisabled();
  });

  it("the Members tab asks for the list when opening", async () => {
    render(<GerenciadorDeCargos aberto aoFechar={() => {}} />);
    await userEvent.click(screen.getByTestId("aba-membros"));
    expect(runtime.listMembers).toHaveBeenCalled();
  });

});
