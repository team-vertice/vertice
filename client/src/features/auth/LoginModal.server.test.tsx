import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { useIdentity } from "@/stores/identity";
import type { Profile } from "@/types/roles";
import { EntradaModal } from "./LoginModal";

vi.mock("@/lib/runtime", () => ({
  entrarComConta: vi.fn(),
  entrarComoVisitante: vi.fn(),
  sairDaConta: vi.fn(),
}));
vi.mock("@/lib/identity/client", () => ({
  setDisplayName: vi.fn(),
  trocarUsuario: vi.fn(),
}));
vi.mock("@/lib/desktop/bridge", () => ({ getDesktopBridge: () => null }));

const identidade = await import("@/lib/identity/client");

const perfil: Profile = {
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
      mode: "servidor",
      authenticated: true,
      account: true,
      name: "marina",
      profile: perfil,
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
    const aoAbrirCargos = vi.fn();
    render(
      <EntradaModal aberto aoFechar={() => {}} aoAbrirCargos={aoAbrirCargos} />,
    );
    expect(screen.getByTestId("conta-resumo")).toBeInTheDocument();
    expect(screen.getByText("marina@exemplo.com")).toBeInTheDocument();
    expect(screen.getAllByText("DJ").length).toBeGreaterThan(0);
    await userEvent.click(screen.getByTestId("abrir-cargos"));
    expect(aoAbrirCargos).toHaveBeenCalled();
  });

  it("without guests, the guest tab does not exist", () => {
    render(<EntradaModal aberto aoFechar={() => {}} />);
    expect(screen.queryByText("Convidado")).not.toBeInTheDocument();
  });

  it("with guests, the tab is gone after signing in to an account", () => {
    useCall.setState({ guests: true });
    render(<EntradaModal aberto aoFechar={() => {}} />);
    expect(screen.queryByTestId("aba-convidado")).not.toBeInTheDocument();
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
    render(<EntradaModal aberto aoFechar={() => {}} />);

    expect(screen.queryByTestId("conta-identidade")).toBeNull();
    expect(screen.getByTestId("entrada-usuario")).toBeInTheDocument();
    expect(screen.getByText("Você é convidado.")).toBeInTheDocument();
  });

  it("expired session appears as a notice in the entry", () => {
    useCall.setState({
      authenticated: false,
      profile: null,
      sessionExpired: "Sua sessão expirou. Entre de novo.",
    });
    render(<EntradaModal />);
    expect(screen.getByTestId("sessao-expirada")).toHaveTextContent(
      "Sua sessão expirou",
    );
  });

  it("the tab account requires the minimum server password", async () => {
    useCall.setState({ authenticated: false, profile: null });
    render(<EntradaModal aberto aoFechar={() => {}} />);
    await userEvent.type(screen.getByTestId("entrada-usuario"), "marina");
    await userEvent.type(screen.getByTestId("entrada-senha"), "123");
    await userEvent.click(screen.getByTestId("botao-entrar"));
    expect(screen.getByTestId("erro-local")).toHaveTextContent("8 caracteres");
  });

  it("shows nickname and saves display name", async () => {
    useCall.setState({ profile: { ...perfil, displayName: "Marina Costa" } });
    render(<EntradaModal aberto aoFechar={() => {}} />);

    expect(screen.getByTestId("conta-resumo")).toHaveTextContent("Marina Costa");
    expect(screen.getByTestId("conta-resumo")).toHaveTextContent("@marina");

    const campo = screen.getByTestId("entrada-exibicao");
    expect(campo).toHaveValue("Marina Costa");
    // Nothing has changed: the button starts off.
    expect(screen.getByTestId("salvar-exibicao")).toBeDisabled();

    await userEvent.clear(campo);
    await userEvent.type(campo, "Marina do Pátio");
    await userEvent.click(screen.getByTestId("salvar-exibicao"));

    expect(identidade.setDisplayName).toHaveBeenCalledWith("Marina do Pátio");
  });

  it("change login with password, within the deadline", async () => {
    useCall.setState({
      profile: {
        ...perfil,
        hasPassword: true,
        usernameChange: { days: 30, nextChangeAt: null, daysLeft: 0 },
      },
    });
    render(<EntradaModal aberto aoFechar={() => {}} />);

    expect(screen.getByTestId("prazo-do-usuario")).toHaveTextContent(
      "a cada 30 dias",
    );
    const login = screen.getByTestId("entrada-novo-usuario");
    expect(login).not.toBeDisabled();

    await userEvent.clear(login);
    await userEvent.type(login, "marina-nova");
    await userEvent.type(screen.getByTestId("entrada-senha-troca"), "senha-boa-123");
    await userEvent.click(screen.getByTestId("salvar-usuario"));

    expect(identidade.trocarUsuario).toHaveBeenCalledWith(
      "marina-nova",
      "senha-boa-123",
    );
  });

  it("with a deadline in progress, login is stuck and the date appears", () => {
    const proximaEm = new Date("2026-03-10T12:00:00Z").getTime();
    useCall.setState({
      profile: { ...perfil, usernameChange: { days: 30, nextChangeAt: proximaEm, daysLeft: 12 } },
    });
    render(<EntradaModal aberto aoFechar={() => {}} />);

    expect(screen.getByTestId("entrada-novo-usuario")).toBeDisabled();
    expect(screen.getByTestId("salvar-usuario")).toBeDisabled();
    expect(screen.getByTestId("prazo-do-usuario")).toHaveTextContent(
      new Date(proximaEm).toLocaleDateString("pt-BR"),
    );
    // Without being able to change it, the password is not even asked for.
    expect(screen.queryByTestId("entrada-senha-troca")).toBeNull();
  });

  it("account without password (Google only) changes login without asking for password", () => {
    useCall.setState({
      profile: {
        ...perfil,
        hasPassword: false,
        usernameChange: { days: 30, nextChangeAt: null, daysLeft: 0 },
      },
    });
    render(<EntradaModal aberto aoFechar={() => {}} />);
    expect(screen.queryByTestId("entrada-senha-troca")).toBeNull();
    expect(screen.getByTestId("entrada-novo-usuario")).not.toBeDisabled();
  });

  it("the identity error appears in the account tab", () => {
    useIdentity.setState({ error: "Já existe alguém com esse nome de exibição." });
    render(<EntradaModal aberto aoFechar={() => {}} />);
    expect(screen.getByTestId("erro-identidade")).toHaveTextContent(
      "Já existe alguém",
    );
  });
});
