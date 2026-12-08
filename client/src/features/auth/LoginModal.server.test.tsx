import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { useIdentity } from "@/stores/identity";
import type { Profile } from "@/types/roles";
import { LoginModal } from "./LoginModal";

vi.mock("@/lib/runtime", () => ({
  signIn: vi.fn(),
  enterAsGuest: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("@/lib/identity/client", () => ({
  setDisplayName: vi.fn(),
  changeUsername: vi.fn(),
}));
vi.mock("@/lib/desktop/bridge", () => ({ getDesktopBridge: () => null }));

const identity = await import("@/lib/identity/client");

const profile: Profile = {
  id: "conta-1",
  userName: "marina",
  email: "marina@exemplo.com",
  owner: false,
  guest: false,
  roles: [
    {
      id: "dj",
      name: "DJ",
      color: "#c7f277",
      position: 40,
      permissions: ["gerenciar_cargos"],
      system: false,
    },
  ],
  permissions: ["gerenciar_cargos"],
};

describe("DentroModal on the published server", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    useIdentity.setState({ saving: false, error: null });
    useCall.setState({
      mode: "server",
      authenticated: true,
      account: true,
      name: "marina",
      profile: profile,
      google: false,
      googleClientId: null,
      guests: false,
      minimumPasswordLength: 8,
      sessionExpired: null,
      authenticationError: null,
      enteringAlone: false,
    });
  });

  it("shows the profile and opens roles with permission", async () => {
    const onOpenRoles = vi.fn();
    render(
      <LoginModal open onClose={() => {}} onOpenRoles={onOpenRoles} />,
    );
    expect(screen.getByTestId("account-summary")).toBeInTheDocument();
    expect(screen.getByText("marina@exemplo.com")).toBeInTheDocument();
    expect(screen.getAllByText("DJ").length).toBeGreaterThan(0);
    await userEvent.click(screen.getByTestId("open-roles"));
    expect(onOpenRoles).toHaveBeenCalled();
  });

  it("without guests, the guest tab does not exist", () => {
    render(<LoginModal open onClose={() => {}} />);
    expect(screen.queryByText("Convidado")).not.toBeInTheDocument();
  });

  it("with guests, the tab is gone after signing in to an account", () => {
    useCall.setState({ guests: true });
    render(<LoginModal open onClose={() => {}} />);
    expect(screen.queryByTestId("tab-guest")).not.toBeInTheDocument();
  });

  it("guest does not get the identity editor", () => {
    useCall.setState({
      profile: {
        id: null,
        userName: "visita",
        owner: false,
        guest: true,
        roles: [],
        permissions: [],
      },
    });
    render(<LoginModal open onClose={() => {}} />);

    expect(screen.queryByTestId("account-identity")).toBeNull();
    expect(screen.getByTestId("username-input")).toBeInTheDocument();
    expect(screen.getByText("Você é convidado.")).toBeInTheDocument();
  });

  it("expired session appears as a notice in the entry", () => {
    useCall.setState({
      authenticated: false,
      profile: null,
      sessionExpired: "Sua sessão expirou. Entre de novo.",
    });
    render(<LoginModal />);
    expect(screen.getByTestId("session-expired")).toHaveTextContent(
      "Sua sessão expirou",
    );
  });

  it("the tab account requires the minimum server password", async () => {
    useCall.setState({ authenticated: false, profile: null });
    render(<LoginModal open onClose={() => {}} />);
    await userEvent.type(screen.getByTestId("username-input"), "marina");
    await userEvent.type(screen.getByTestId("password-input"), "123");
    await userEvent.click(screen.getByTestId("login-button"));
    expect(screen.getByTestId("local-error")).toHaveTextContent("8 caracteres");
  });

  it("shows nickname and saves display name", async () => {
    useCall.setState({ profile: { ...profile, displayName: "Marina Costa" } });
    render(<LoginModal open onClose={() => {}} />);

    expect(screen.getByTestId("account-summary")).toHaveTextContent("Marina Costa");
    expect(screen.getByTestId("account-summary")).toHaveTextContent("@marina");

    const field = screen.getByTestId("display-name-input");
    expect(field).toHaveValue("Marina Costa");
    // Nothing has changed: the button starts off.
    expect(screen.getByTestId("save-display-name")).toBeDisabled();

    await userEvent.clear(field);
    await userEvent.type(field, "Marina do Pátio");
    await userEvent.click(screen.getByTestId("save-display-name"));

    expect(identity.setDisplayName).toHaveBeenCalledWith("Marina do Pátio");
  });

  it("change login with password, within the deadline", async () => {
    useCall.setState({
      profile: {
        ...profile,
        hasPassword: true,
        usernameChange: { days: 30, nextChangeAt: null, daysLeft: 0 },
      },
    });
    render(<LoginModal open onClose={() => {}} />);

    expect(screen.getByTestId("username-deadline")).toHaveTextContent(
      "a cada 30 dias",
    );
    const login = screen.getByTestId("new-username-input");
    expect(login).not.toBeDisabled();

    await userEvent.clear(login);
    await userEvent.type(login, "marina-nova");
    await userEvent.type(screen.getByTestId("change-password-input"), "senha-boa-123");
    await userEvent.click(screen.getByTestId("save-username"));

    expect(identity.changeUsername).toHaveBeenCalledWith(
      "marina-nova",
      "senha-boa-123",
    );
  });

  it("with a deadline in progress, login is stuck and the date appears", () => {
    const proximaEm = new Date("2026-03-10T12:00:00Z").getTime();
    useCall.setState({
      profile: { ...profile, usernameChange: { days: 30, nextChangeAt: proximaEm, daysLeft: 12 } },
    });
    render(<LoginModal open onClose={() => {}} />);

    expect(screen.getByTestId("new-username-input")).toBeDisabled();
    expect(screen.getByTestId("save-username")).toBeDisabled();
    expect(screen.getByTestId("username-deadline")).toHaveTextContent(
      new Date(proximaEm).toLocaleDateString("pt-BR"),
    );
    // Without being able to change it, the password is not even asked for.
    expect(screen.queryByTestId("change-password-input")).toBeNull();
  });

  it("account without password (Google only) changes login without asking for password", () => {
    useCall.setState({
      profile: {
        ...profile,
        hasPassword: false,
        usernameChange: { days: 30, nextChangeAt: null, daysLeft: 0 },
      },
    });
    render(<LoginModal open onClose={() => {}} />);
    expect(screen.queryByTestId("change-password-input")).toBeNull();
    expect(screen.getByTestId("new-username-input")).not.toBeDisabled();
  });

  it("a centrally linked account changes login without the local password", async () => {
    useCall.setState({
      profile: {
        ...profile,
        hasPassword: true,
        central: {
          provider: "vertice:srv_TEST",
          subject: "central-marina",
          displayName: "Marina",
          username: "marina",
        },
        usernameChange: { days: 30, nextChangeAt: null, daysLeft: 0 },
      },
    });
    render(<LoginModal open onClose={() => {}} />);

    expect(screen.queryByTestId("change-password-input")).toBeNull();
    expect(screen.getByTestId("central-password-not-needed")).toBeInTheDocument();

    const login = screen.getByTestId("new-username-input");
    await userEvent.clear(login);
    await userEvent.type(login, "marina-nova");
    await userEvent.click(screen.getByTestId("save-username"));

    expect(identity.changeUsername).toHaveBeenCalledWith("marina-nova", "");
  });

  it("the identity error appears in the account tab", () => {
    useIdentity.setState({ error: "Já existe alguém com esse nome de exibição." });
    render(<LoginModal open onClose={() => {}} />);
    expect(screen.getByTestId("identity-error")).toHaveTextContent(
      "Já existe alguém",
    );
  });
});
