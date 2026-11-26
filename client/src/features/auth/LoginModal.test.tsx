import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE } from "@/config";
import { forgetName, rememberName, rememberedName } from "@/lib/identity/rememberedName";
import { useCall } from "@/stores/call";
import { useLocalVpn } from "@/stores/localVpn";
import { EntradaModal } from "./LoginModal";

vi.mock("@/lib/runtime", () => ({
  entrarComoVisitante: vi.fn(),
  entrarComConta: vi.fn(),
}));
vi.mock("@/lib/identity/client", () => ({
  uploadAvatar: vi.fn().mockResolvedValue(undefined),
  setDisplayName: vi.fn(),
  trocarUsuario: vi.fn(),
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
const identidade = await import("@/lib/identity/client");
const contasLocais = await import("@/lib/localAccounts/client");

describe("EntradaModal", () => {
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
    render(<EntradaModal />);
    expect(screen.queryByTestId("modal-entrada")).not.toBeInTheDocument();
  });

  it("opens directly on the VPN tab when the sidebar asks for it", () => {
    render(<EntradaModal aberto abaInicial="vpn" />);
    expect(screen.getByTestId("vpn-desktop-only")).toBeInTheDocument();
    expect(screen.getByTestId("aba-vpn")).toHaveClass("active");
  });

  it("hides the Server section while the local VPN is hosting or joined", async () => {
    (window as unknown as { vertice?: unknown }).vertice = {
      desktop: true,
      platform: "linux",
      servidor: vi.fn(async () => ({
        emUso: "http://localhost:8080",
        configurado: null,
        embutido: true,
      })),
    };
    useLocalVpn.setState({ mode: "host", phase: "connected" });
    const { rerender } = render(<EntradaModal aberto abaInicial="account" />);
    expect(screen.getByTestId("entrada-usuario")).toBeInTheDocument();
    expect(screen.queryByTestId("config-servidor")).not.toBeInTheDocument();

    useLocalVpn.setState({ mode: "join", phase: "connected" });
    rerender(<EntradaModal aberto abaInicial="account" />);
    expect(screen.queryByTestId("config-servidor")).not.toBeInTheDocument();

    useLocalVpn.setState({ mode: "off", phase: "off" });
    rerender(<EntradaModal aberto abaInicial="account" />);
    expect(await screen.findByTestId("config-servidor")).toBeInTheDocument();
  });

  it("the Configuration tab shows the shortcuts and lets you forget the name", async () => {
    rememberName("marina");
    render(<EntradaModal />);
    await userEvent.click(screen.getByTestId("aba-configuracao"));
    expect(screen.getByTestId("shortcut-settings")).toBeInTheDocument();
    expect(screen.getByText("marina")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("esquecer-nome"));
    expect(rememberedName()).toBeNull();
    expect(screen.queryByTestId("esquecer-nome")).not.toBeInTheDocument();
  });

  it("the Configuration tab brings notification options", async () => {
    render(<EntradaModal />);
    await userEvent.click(screen.getByTestId("aba-configuracao"));
    expect(screen.getByTestId("notificacoes")).toBeInTheDocument();
    expect(screen.getByTestId("som-das-notificacoes")).toBeInTheDocument();
  });

  it("disappears as soon as the session is accepted", () => {
    useCall.setState({ authenticated: true });
    render(<EntradaModal />);
    expect(screen.queryByTestId("modal-entrada")).not.toBeInTheDocument();
  });

  it("enter as a guest and remember the name for next time", async () => {
    render(<EntradaModal />);
    await userEvent.type(screen.getByTestId("entrada-nome"), "marina");
    await userEvent.click(screen.getByTestId("botao-visitante"));
    expect(runtime.entrarComoVisitante).toHaveBeenCalledWith("marina");
    expect(localStorage.getItem(STORAGE.name)).toBe("marina");
  });

  it("does not close the modal before the server answers", async () => {
    const aoFechar = vi.fn();
    render(<EntradaModal aoFechar={aoFechar} />);
    await userEvent.click(screen.getByTestId("aba-conta"));
    await userEvent.type(screen.getByTestId("entrada-usuario"), "marina");
    await userEvent.type(screen.getByTestId("entrada-senha"), "12345678");
    await userEvent.click(screen.getByTestId("botao-entrar"));
    expect(runtime.entrarComConta).toHaveBeenCalled();
    expect(aoFechar).not.toHaveBeenCalled();
  });

  it("do not enter a blank name", async () => {
    render(<EntradaModal />);
    await userEvent.type(screen.getByTestId("entrada-nome"), "   ");
    await userEvent.click(screen.getByTestId("botao-visitante"));
    expect(runtime.entrarComoVisitante).not.toHaveBeenCalled();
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
    render(<EntradaModal aberto aoAbrirCargos={() => {}} />);
    await userEvent.click(screen.getByTestId("aba-conta"));
    expect(screen.queryByTestId("aba-convidado")).not.toBeInTheDocument();
    expect(screen.queryByTestId("abrir-cargos")).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId("abrir-contas-locais"));
    await screen.findByTestId("modal-contas-locais");
    await screen.findByTestId("contas-locais");
    expect(screen.getByTestId("conta-local-host-1")).toBeInTheDocument();
    expect(screen.getByTestId("conta-local-conta-2")).toBeInTheDocument();
    expect(
      screen.queryByTestId("excluir-local-host-1"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("excluir-local-conta-2")).toBeInTheDocument();

    await userEvent.click(screen.getByTestId("alterar-senha-local-conta-2"));
    await userEvent.type(
      screen.getByTestId("senha-local-conta-2"),
      "senha-nova-123",
    );
    await userEvent.click(screen.getByTestId("salvar-senha-local-conta-2"));
    expect(contasLocais.changeLocalPassword).toHaveBeenCalledWith(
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
    render(<EntradaModal aberto />);
    await userEvent.click(screen.getByTestId("abrir-contas-locais"));
    await screen.findByTestId("modal-contas-locais");
    await screen.findByTestId("contas-locais");
    expect(screen.getByTestId("conta-local-conta-2")).toBeInTheDocument();
    expect(screen.getByTestId("excluir-local-conta-2")).toBeInTheDocument();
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
    render(<EntradaModal aberto />);
    const file = new File(["imagem"], "avatar.png", { type: "image/png" });
    await userEvent.upload(screen.getByTestId("entrada-avatar"), file);
    expect(identidade.uploadAvatar).toHaveBeenCalledWith(file);
  });

  it("refuse short password before disturbing the server", async () => {
    render(<EntradaModal />);
    await userEvent.click(screen.getByText("Conta"));
    await userEvent.type(screen.getByTestId("entrada-usuario"), "marina");
    await userEvent.type(screen.getByTestId("entrada-senha"), "123");
    await userEvent.click(screen.getByTestId("botao-entrar"));
    expect(runtime.entrarComConta).not.toHaveBeenCalled();
  });

  it("in local mode it also asks for confirmation and creates the account", async () => {
    render(<EntradaModal />);
    await userEvent.click(screen.getByText("Conta"));
    await userEvent.type(screen.getByTestId("entrada-usuario"), "ana");
    await userEvent.type(screen.getByTestId("entrada-senha"), "senha-boa-123");
    await userEvent.type(screen.getByTestId("entrada-senha-confirmacao"), "senha-boa-123");
    await userEvent.click(screen.getByTestId("botao-registrar"));
    expect(runtime.entrarComConta).toHaveBeenCalledWith(
      "register",
      "ana",
      "senha-boa-123",
      expect.any(Boolean),
    );
  });

  it("different passwords do not become an account", async () => {
    render(<EntradaModal />);
    await userEvent.click(screen.getByText("Conta"));
    await userEvent.type(screen.getByTestId("entrada-usuario"), "ana");
    await userEvent.type(screen.getByTestId("entrada-senha"), "senha-boa-123");
    await userEvent.type(screen.getByTestId("entrada-senha-confirmacao"), "outra-senha-1");
    await userEvent.click(screen.getByTestId("botao-registrar"));
    expect(screen.getByTestId("erro-local")).toHaveTextContent(/não conferem/i);
    expect(runtime.entrarComConta).not.toHaveBeenCalled();
  });

  it("shows the reason when the server refuses", async () => {
    useCall.setState({ authenticationError: "Senha incorreta." });
    render(<EntradaModal />);
    // The server warning appears in the Account tab; in local mode the home tab is
    // that of a guest.
    await userEvent.click(screen.getByText("Conta"));
    expect(screen.getByTestId("erro-autenticacao")).toHaveTextContent("Senha incorreta.");
  });
});

describe("modal reopened by gear", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useCall.setState({ authenticated: true, name: "marina", authenticationError: null });
  });

  it("stays out of the way while nobody asks", () => {
    render(<EntradaModal />);
    expect(screen.queryByTestId("modal-entrada")).not.toBeInTheDocument();
  });

  it("opens when requested, even with an active session", () => {
    render(<EntradaModal aberto aoFechar={() => {}} />);
    expect(screen.getByTestId("modal-entrada")).toBeInTheDocument();
    expect(screen.getByTestId("fechar-entrada")).toBeInTheDocument();
  });

  it("does not close when the name has not changed", async () => {
    const aoFechar = vi.fn();
    render(<EntradaModal aberto aoFechar={aoFechar} />);
    await userEvent.clear(screen.getByTestId("entrada-nome"));
    await userEvent.type(screen.getByTestId("entrada-nome"), "marina");
    await userEvent.click(screen.getByTestId("botao-visitante"));
    expect(runtime.entrarComoVisitante).not.toHaveBeenCalled();
    expect(aoFechar).not.toHaveBeenCalled();
  });

  it("change the name by entering it again", async () => {
    render(<EntradaModal aberto aoFechar={() => {}} />);
    await userEvent.clear(screen.getByTestId("entrada-nome"));
    await userEvent.type(screen.getByTestId("entrada-nome"), "ana");
    await userEvent.click(screen.getByTestId("botao-visitante"));
    expect(runtime.entrarComoVisitante).toHaveBeenCalledWith("ana");
  });
});
