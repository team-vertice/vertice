import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE } from "@/config";
import { forgetName, rememberName, rememberedName } from "@/lib/identity/rememberedName";
import { useCall } from "@/stores/call";
import { useLocalVpn } from "@/stores/localVpn";
import { LoginModal } from "./LoginModal";

vi.mock("@/lib/runtime", () => ({
  enterAsGuest: vi.fn(),
  signIn: vi.fn(),
}));
vi.mock("@/lib/identity/client", () => ({
  uploadAvatar: vi.fn().mockResolvedValue(undefined),
  setDisplayName: vi.fn(),
  changeUsername: vi.fn(),
}));
vi.mock("@/lib/desktop/bridge", () => ({
  getDesktopBridge: () =>
    (window as unknown as { vertice?: { desktop?: boolean } }).vertice?.desktop
      ? (window as unknown as { vertice: unknown }).vertice
      : null,
  getVpnBridge: () => null,
}));
vi.mock("@/lib/localAccounts/client", () => ({
  listLocalAccounts: vi.fn().mockResolvedValue([
    {
      id: "host-1",
      username: "cesar",
      displayName: "César",
      current: true,
      online: true,
      avatar: null,
      avatarMime: null,
    },
    {
      id: "conta-2",
      username: "marina",
      displayName: "Marina",
      current: false,
      online: false,
      avatar: null,
      avatarMime: null,
    },
  ]),
  changeLocalPassword: vi.fn().mockResolvedValue(undefined),
  deleteLocalAccount: vi.fn().mockResolvedValue(undefined),
}));

const runtime = await import("@/lib/runtime");
const identity = await import("@/lib/identity/client");
const localAccounts = await import("@/lib/localAccounts/client");

describe("LoginModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useCall.setState({ authenticated: false, authenticationError: null, enteringAlone: false });
    useLocalVpn.setState({ mode: "off", phase: "off" });
    forgetName();
  });

  afterEach(() => {
    delete (window as unknown as { vertice?: unknown }).vertice;
  });

  it("does not appear while logging in alone with name remembered", () => {
    useCall.setState({ enteringAlone: true });
    render(<LoginModal />);
    expect(screen.queryByTestId("login-modal")).not.toBeInTheDocument();
  });

  it("skips the entrance animation on the boot screen", () => {
    render(<LoginModal />);
    expect(screen.getByTestId("login-modal")).toHaveClass(
      "modal-backdrop--initial",
    );
  });

  it("keeps the entrance animation when opened later", () => {
    render(<LoginModal open />);
    expect(screen.getByTestId("login-modal")).not.toHaveClass(
      "modal-backdrop--initial",
    );
  });

  it("opens directly on the VPN tab when the sidebar asks for it", async () => {
    render(<LoginModal open initialTab="vpn" />);
    expect(await screen.findByTestId("vpn-desktop-only")).toBeInTheDocument();
    expect(screen.getByTestId("tab-vpn")).toHaveClass("active");
  });

  it("does not show a server address section in the account tab", () => {
    (window as unknown as { vertice?: unknown }).vertice = {
      desktop: true,
      platform: "linux",
      servidor: vi.fn(async () => ({
        emUso: "http://localhost:8080",
        configurado: null,
        embutido: true,
      })),
    };
    render(<LoginModal open initialTab="account" />);
    expect(screen.getByTestId("username-input")).toBeInTheDocument();
    expect(screen.queryByTestId("server-config")).not.toBeInTheDocument();
  });

  it("the Configuration tab shows the shortcuts and lets you forget the name", async () => {
    rememberName("marina");
    render(<LoginModal />);
    await userEvent.click(screen.getByTestId("tab-settings"));
    expect(await screen.findByTestId("shortcut-settings")).toBeInTheDocument();
    expect(screen.getByText("marina")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("forget-name"));
    expect(rememberedName()).toBeNull();
    expect(screen.queryByTestId("forget-name")).not.toBeInTheDocument();
  });

  it("the Configuration tab brings notification options", async () => {
    render(<LoginModal />);
    await userEvent.click(screen.getByTestId("tab-settings"));
    expect(await screen.findByTestId("notifications")).toBeInTheDocument();
    expect(screen.getByTestId("notification-sound")).toBeInTheDocument();
  });

  it("disappears as soon as the session is accepted", () => {
    useCall.setState({ authenticated: true });
    render(<LoginModal />);
    expect(screen.queryByTestId("login-modal")).not.toBeInTheDocument();
  });

  it("enter as a guest and remember the name for next time", async () => {
    render(<LoginModal />);
    await userEvent.type(screen.getByTestId("name-input"), "marina");
    await userEvent.click(screen.getByTestId("guest-button"));
    expect(runtime.enterAsGuest).toHaveBeenCalledWith("marina");
    expect(localStorage.getItem(STORAGE.name)).toBe("marina");
  });

  it("does not close the modal before the server answers", async () => {
    const onClose = vi.fn();
    render(<LoginModal onClose={onClose} />);
    await userEvent.click(screen.getByTestId("tab-account"));
    await userEvent.type(screen.getByTestId("username-input"), "marina");
    await userEvent.type(screen.getByTestId("password-input"), "12345678");
    await userEvent.click(screen.getByTestId("login-button"));
    expect(runtime.signIn).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("do not enter a blank name", async () => {
    render(<LoginModal />);
    await userEvent.type(screen.getByTestId("name-input"), "   ");
    await userEvent.click(screen.getByTestId("guest-button"));
    expect(runtime.enterAsGuest).not.toHaveBeenCalled();
  });

  it("host manages the local accounts from the Account tab", async () => {
    useCall.setState({
      mode: "local",
      authenticated: true,
      account: true,
      name: "César",
      profile: {
        id: "host-1",
        userName: "cesar",
        displayName: "César",
        owner: true,
        guest: false,
        roles: [],
        permissions: [],
      },
    });
    render(<LoginModal open onOpenRoles={() => {}} />);
    await userEvent.click(screen.getByTestId("tab-account"));
    expect(screen.queryByTestId("tab-guest")).not.toBeInTheDocument();
    expect(screen.queryByTestId("open-roles")).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId("open-local-accounts"));
    await screen.findByTestId("local-accounts-modal");
    await screen.findByTestId("local-accounts");
    expect(screen.getByTestId("local-account-host-1")).toBeInTheDocument();
    expect(screen.getByTestId("local-account-conta-2")).toBeInTheDocument();
    expect(
      screen.queryByTestId("delete-local-account-host-1"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("delete-local-account-conta-2")).toBeInTheDocument();

    await userEvent.click(screen.getByTestId("change-local-password-conta-2"));
    await userEvent.type(
      screen.getByTestId("local-password-conta-2"),
      "senha-nova-123",
    );
    await userEvent.click(screen.getByTestId("save-local-password-conta-2"));
    expect(localAccounts.changeLocalPassword).toHaveBeenCalledWith(
      "conta-2",
      "senha-nova-123",
    );
  });

  it("guest on the host machine also manages local accounts", async () => {
    useCall.setState({
      mode: "local",
      authenticated: true,
      account: false,
      name: "visita",
      profile: {
        id: null,
        userName: "visita",
        displayName: "visita",
        owner: true,
        guest: true,
        roles: [],
        permissions: [],
      },
    });
    render(<LoginModal open />);
    await userEvent.click(screen.getByTestId("open-local-accounts"));
    await screen.findByTestId("local-accounts-modal");
    await screen.findByTestId("local-accounts");
    expect(screen.getByTestId("local-account-conta-2")).toBeInTheDocument();
    expect(screen.getByTestId("delete-local-account-conta-2")).toBeInTheDocument();
  });

  it("local guest can choose an image", async () => {
    useCall.setState({
      mode: "local",
      authenticated: true,
      account: false,
      name: "marina",
      profile: {
        id: null,
        userName: "marina",
        displayName: "marina",
        avatar: null,
        avatarMime: null,
        owner: false,
        guest: true,
        roles: [],
        permissions: [],
      },
    });
    render(<LoginModal open />);
    const file = new File(["imagem"], "avatar.png", { type: "image/png" });
    await userEvent.upload(screen.getByTestId("avatar-input"), file);
    expect(identity.uploadAvatar).toHaveBeenCalledWith(file);
  });

  it("shows login first and reveals registration only when asked", async () => {
    render(<LoginModal />);
    await userEvent.click(screen.getByText("Conta"));

    expect(screen.getByTestId("login-button")).toBeInTheDocument();
    expect(screen.queryByTestId("register-button")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("password-confirmation-input"),
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByTestId("toggle-register"));

    expect(screen.getByTestId("register-button")).toBeInTheDocument();
    expect(
      screen.getByTestId("password-confirmation-input"),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("login-button")).not.toBeInTheDocument();
    expect(screen.getByTestId("toggle-register")).toHaveTextContent(
      "Já tenho conta",
    );
  });

  it("refuse short password before disturbing the server", async () => {
    render(<LoginModal />);
    await userEvent.click(screen.getByText("Conta"));
    await userEvent.type(screen.getByTestId("username-input"), "marina");
    await userEvent.type(screen.getByTestId("password-input"), "123");
    await userEvent.click(screen.getByTestId("login-button"));
    expect(runtime.signIn).not.toHaveBeenCalled();
  });

  it("in local mode it also asks for confirmation and creates the account", async () => {
    render(<LoginModal />);
    await userEvent.click(screen.getByText("Conta"));
    await userEvent.type(screen.getByTestId("username-input"), "ana");
    await userEvent.type(screen.getByTestId("password-input"), "senha-boa-123");
    await userEvent.click(screen.getByTestId("toggle-register"));
    await userEvent.type(screen.getByTestId("password-confirmation-input"), "senha-boa-123");
    await userEvent.click(screen.getByTestId("register-button"));
    expect(runtime.signIn).toHaveBeenCalledWith(
      "register",
      "ana",
      "senha-boa-123",
      expect.any(Boolean),
    );
  });

  it("different passwords do not become an account", async () => {
    render(<LoginModal />);
    await userEvent.click(screen.getByText("Conta"));
    await userEvent.type(screen.getByTestId("username-input"), "ana");
    await userEvent.type(screen.getByTestId("password-input"), "senha-boa-123");
    await userEvent.click(screen.getByTestId("toggle-register"));
    await userEvent.type(screen.getByTestId("password-confirmation-input"), "outra-senha-1");
    await userEvent.click(screen.getByTestId("register-button"));
    expect(screen.getByTestId("local-error")).toHaveTextContent(/não conferem/i);
    expect(runtime.signIn).not.toHaveBeenCalled();
  });

  it("shows the reason when the server refuses", async () => {
    useCall.setState({ authenticationError: "Senha incorreta." });
    render(<LoginModal />);
    // The server warning appears in the Account tab; in local mode the home tab is
    // that of a guest.
    await userEvent.click(screen.getByText("Conta"));
    expect(screen.getByTestId("authentication-error")).toHaveTextContent("Senha incorreta.");
  });
});

describe("modal reopened by gear", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useCall.setState({ authenticated: true, name: "marina", authenticationError: null });
  });

  it("stays out of the way while nobody asks", () => {
    render(<LoginModal />);
    expect(screen.queryByTestId("login-modal")).not.toBeInTheDocument();
  });

  it("opens when requested, even with an active session", () => {
    render(<LoginModal open onClose={() => {}} />);
    expect(screen.getByTestId("login-modal")).toBeInTheDocument();
    expect(screen.getByTestId("close-login")).toBeInTheDocument();
  });

  it("does not close when the name has not changed", async () => {
    const onClose = vi.fn();
    render(<LoginModal open onClose={onClose} />);
    await userEvent.clear(screen.getByTestId("name-input"));
    await userEvent.type(screen.getByTestId("name-input"), "marina");
    await userEvent.click(screen.getByTestId("guest-button"));
    expect(runtime.enterAsGuest).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("change the name by entering it again", async () => {
    render(<LoginModal open onClose={() => {}} />);
    await userEvent.clear(screen.getByTestId("name-input"));
    await userEvent.type(screen.getByTestId("name-input"), "ana");
    await userEvent.click(screen.getByTestId("guest-button"));
    expect(runtime.enterAsGuest).toHaveBeenCalledWith("ana");
  });
});
