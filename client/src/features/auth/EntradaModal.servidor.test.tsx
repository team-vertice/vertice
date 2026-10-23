import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useChamada } from "@/stores/chamada";
import type { Perfil } from "@/types/cargos";
import { EntradaModal } from "./EntradaModal";

vi.mock("@/lib/runtime", () => ({
  entrarComConta: vi.fn(),
  entrarComoVisitante: vi.fn(),
  sairDaConta: vi.fn(),
}));
vi.mock("@/lib/desktop/ponte", () => ({ obterPonte: () => null }));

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
});
