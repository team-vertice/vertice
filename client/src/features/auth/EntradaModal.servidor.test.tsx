import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useChamada } from "@/stores/chamada";
import { useIdentidade } from "@/stores/identidade";
import type { Perfil } from "@/types/cargos";
import { EntradaModal } from "./EntradaModal";

vi.mock("@/lib/runtime", () => ({
  entrarComConta: vi.fn(),
  entrarComoVisitante: vi.fn(),
  sairDaConta: vi.fn(),
}));
vi.mock("@/lib/identidade/cliente", () => ({
  definirExibicao: vi.fn(),
  trocarUsuario: vi.fn(),
}));
vi.mock("@/lib/desktop/ponte", () => ({ obterPonte: () => null }));

const identidade = await import("@/lib/identidade/cliente");

const perfil: Perfil = {
  id: "conta-1",
  usuario: "marina",
  email: "marina@exemplo.com",
  dono: false,
  convidado: false,
  cargos: [
    {
      id: "dj",
      nome: "DJ",
      cor: "#c7f277",
      posicao: 40,
      permissoes: ["gerenciar_cargos"],
      sistema: false,
    },
  ],
  permissoes: ["gerenciar_cargos"],
};

describe("EntradaModal no servidor publicado", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    useIdentidade.setState({ salvando: false, erro: null });
    useChamada.setState({
      modo: "servidor",
      autenticado: true,
      conta: true,
      nome: "marina",
      perfil,
      google: false,
      googleClientId: null,
      convidados: false,
      senhaMinima: 8,
      sessaoExpirada: null,
      erroDeAutenticacao: null,
      entrandoSozinho: false,
    });
  });

  it("mostra o perfil e abre os cargos com permissão", async () => {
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

  it("sem convidados, a aba Convidado não existe", () => {
    render(<EntradaModal aberto aoFechar={() => {}} />);
    expect(screen.queryByText("Convidado")).not.toBeInTheDocument();
  });

  it("convidado não ganha o editor de identidade", () => {
    useChamada.setState({
      perfil: {
        id: null,
        usuario: "visita",
        dono: false,
        convidado: true,
        cargos: [],
        permissoes: [],
      },
    });
    render(<EntradaModal aberto aoFechar={() => {}} />);

    expect(screen.queryByTestId("conta-identidade")).toBeNull();
    expect(screen.getByTestId("entrada-usuario")).toBeInTheDocument();
    expect(screen.getByText("Você é convidado.")).toBeInTheDocument();
  });

  it("sessão expirada aparece como aviso na entrada", () => {
    useChamada.setState({
      autenticado: false,
      perfil: null,
      sessaoExpirada: "Sua sessão expirou. Entre de novo.",
    });
    render(<EntradaModal />);
    expect(screen.getByTestId("sessao-expirada")).toHaveTextContent(
      "Sua sessão expirou",
    );
  });

  it("a aba Conta exige o mínimo de senha do servidor", async () => {
    useChamada.setState({ autenticado: false, perfil: null });
    render(<EntradaModal aberto aoFechar={() => {}} />);
    await userEvent.type(screen.getByTestId("entrada-usuario"), "marina");
    await userEvent.type(screen.getByTestId("entrada-senha"), "123");
    await userEvent.click(screen.getByTestId("botao-entrar"));
    expect(screen.getByTestId("erro-local")).toHaveTextContent("8 caracteres");
  });

  it("mostra o nick e salva o nome de exibição", async () => {
    useChamada.setState({ perfil: { ...perfil, exibicao: "Marina Costa" } });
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

    expect(identidade.definirExibicao).toHaveBeenCalledWith("Marina do Pátio");
  });

  it("troca o login com a senha, dentro do prazo", async () => {
    useChamada.setState({
      perfil: {
        ...perfil,
        comSenha: true,
        troca: { dias: 30, proximaEm: null, faltamDias: 0 },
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

  it("com prazo em andamento, o login fica travado e a data aparece", () => {
    const proximaEm = new Date("2026-03-10T12:00:00Z").getTime();
    useChamada.setState({
      perfil: { ...perfil, troca: { dias: 30, proximaEm, faltamDias: 12 } },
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

  it("conta sem senha (só Google) troca o login sem pedir senha", () => {
    useChamada.setState({
      perfil: {
        ...perfil,
        comSenha: false,
        troca: { dias: 30, proximaEm: null, faltamDias: 0 },
      },
    });
    render(<EntradaModal aberto aoFechar={() => {}} />);
    expect(screen.queryByTestId("entrada-senha-troca")).toBeNull();
    expect(screen.getByTestId("entrada-novo-usuario")).not.toBeDisabled();
  });

  it("o erro da identidade aparece na aba Conta", () => {
    useIdentidade.setState({ erro: "Já existe alguém com esse nome de exibição." });
    render(<EntradaModal aberto aoFechar={() => {}} />);
    expect(screen.getByTestId("erro-identidade")).toHaveTextContent(
      "Já existe alguém",
    );
  });
});
