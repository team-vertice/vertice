import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { useRoles } from "@/stores/roles";
import { UserCard } from "./UserCard";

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
  element.setAttribute("data-profile-user-name", "marina");
  element.setAttribute("data-profile-name", "Marina");
  element.setAttribute("data-profile-account-id", "conta-1");
  element.setAttribute("data-profile-avatar", "");
  element.setAttribute("data-profile-avatar-mime", "");
  element.setAttribute("data-profile-owner", "0");
  element.setAttribute("data-profile-roles", "[]");
  element.setAttribute("data-profile-role", "null");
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
  useCall.setState({ profile: gerente() });
  useRoles.setState({
    roles: [CARGO],
    members: [],
    myMaxRole: 1000,
    saving: false,
    error: null,
  });
});

describe("user card", () => {
  it("opens with avatar, name and the quick add-role button", () => {
    render(<UserCard />);
    fireEvent.click(pessoa());

    const card = screen.getByTestId("user-card");
    expect(card).toHaveTextContent("Marina");
    expect(screen.getByTestId("add-role")).toBeInTheDocument();
    expect(card).not.toHaveTextContent("DJ");
  });

  it("shows the current role badges next to the + button", () => {
    render(<UserCard />);
    fireEvent.click(
      pessoa({
        "data-profile-roles": JSON.stringify([
          { id: "moderador", name: "Moderador", color: "#8ab4f8", system: true },
        ]),
      }),
    );

    const card = screen.getByTestId("user-card");
    expect(card).toHaveTextContent("Moderador");
    expect(screen.getByTestId("add-role")).toBeInTheDocument();
  });

  it("removes a badge through the x on its left", () => {
    render(<UserCard />);
    fireEvent.click(
      pessoa({
        "data-profile-roles": JSON.stringify([CARGO]),
      }),
    );

    fireEvent.click(screen.getByTestId("remove-role-dj"));
    expect(rolesClient.removeRoleFrom).toHaveBeenCalledWith("conta-1", "dj");
  });

  it("adds a role from the + menu", () => {
    render(<UserCard />);
    fireEvent.click(pessoa());
    fireEvent.click(screen.getByTestId("add-role"));

    expect(rolesClient.listMembers).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("menuitem", { name: /DJ/ }));
    expect(rolesClient.assignRole).toHaveBeenCalledWith("conta-1", "dj");
  });

  it("closes on an outside click", () => {
    render(<UserCard />);
    fireEvent.click(pessoa());
    expect(screen.getByTestId("user-card")).toBeInTheDocument();

    fireEvent.pointerDown(document.body);
    expect(screen.queryByTestId("user-card")).toBeNull();
  });

  it("does not open from a button inside the row", () => {
    render(<UserCard />);
    const row = pessoa();
    const button = document.createElement("button");
    row.append(button);
    fireEvent.click(button);
    expect(screen.queryByTestId("user-card")).toBeNull();
  });
});
