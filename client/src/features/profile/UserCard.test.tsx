import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { useRoles } from "@/stores/roles";
import { CartaoDeUsuario } from "./UserCard";

vi.mock("@/lib/roles/client", () => ({
  assignRole: vi.fn(),
  removeRoleFrom: vi.fn(),
  listMembers: vi.fn(),
  listRoles: vi.fn(),
}));
const rolesClient = await import("@/lib/roles/client");

const CARGO = {
  id: "dj",
  name: "DJ",
  color: "#c58af9",
  position: 20,
  permissions: [],
  system: false,
};

function pessoa(extra: Record<string, string> = {}) {
  const element = document.createElement("li");
  element.setAttribute("data-perfil-usuario", "marina");
  element.setAttribute("data-perfil-nome", "Marina");
  element.setAttribute("data-perfil-conta", "conta-1");
  element.setAttribute("data-perfil-avatar", "");
  element.setAttribute("data-perfil-avatar-mime", "");
  element.setAttribute("data-perfil-dono", "0");
  element.setAttribute("data-perfil-cargos", "[]");
  element.setAttribute("data-perfil-cargo", "null");
  for (const [key, value] of Object.entries(extra))
    element.setAttribute(key, value);
  document.body.append(element);
  return element;
}

const gerente = () =>
  ({
    id: "me",
    userName: "eu",
    displayName: "eu",
    owner: false,
    guest: false,
    roles: [],
    permissions: ["gerenciar_membros"],
  }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  useCall.setState({ perfil: gerente() });
  useRoles.setState({
    cargos: [CARGO],
    membros: [],
    meuCargoMaximo: 1000,
    salvando: false,
    erro: null,
  });
});

describe("user card", () => {
  it("opens with avatar, name and the quick add-role button", () => {
    render(<CartaoDeUsuario />);
    fireEvent.click(pessoa());

    const card = screen.getByTestId("cartao-de-usuario");
    expect(card).toHaveTextContent("Marina");
    expect(screen.getByTestId("adicionar-cargo")).toBeInTheDocument();
    expect(card).not.toHaveTextContent("DJ");
  });

  it("shows the current role badges next to the + button", () => {
    render(<CartaoDeUsuario />);
    fireEvent.click(
      pessoa({
        "data-perfil-cargos": JSON.stringify([
          { id: "moderador", name: "Moderador", color: "#8ab4f8", system: true },
        ]),
      }),
    );

    const card = screen.getByTestId("cartao-de-usuario");
    expect(card).toHaveTextContent("Moderador");
    expect(screen.getByTestId("adicionar-cargo")).toBeInTheDocument();
  });

  it("removes a badge through the x on its left", () => {
    render(<CartaoDeUsuario />);
    fireEvent.click(
      pessoa({
        "data-perfil-cargos": JSON.stringify([CARGO]),
      }),
    );

    fireEvent.click(screen.getByTestId("remover-cargo-dj"));
    expect(rolesClient.removeRoleFrom).toHaveBeenCalledWith("conta-1", "dj");
  });

  it("adds a role from the + menu", () => {
    render(<CartaoDeUsuario />);
    fireEvent.click(pessoa());
    fireEvent.click(screen.getByTestId("adicionar-cargo"));

    expect(rolesClient.listMembers).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("menuitem", { name: /DJ/ }));
    expect(rolesClient.assignRole).toHaveBeenCalledWith("conta-1", "dj");
  });

  it("closes on an outside click", () => {
    render(<CartaoDeUsuario />);
    fireEvent.click(pessoa());
    expect(screen.getByTestId("cartao-de-usuario")).toBeInTheDocument();

    fireEvent.pointerDown(document.body);
    expect(screen.queryByTestId("cartao-de-usuario")).toBeNull();
  });

  it("does not open from a button inside the row", () => {
    render(<CartaoDeUsuario />);
    const row = pessoa();
    const button = document.createElement("button");
    row.append(button);
    fireEvent.click(button);
    expect(screen.queryByTestId("cartao-de-usuario")).toBeNull();
  });
});
