import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ARMAZENAMENTO } from "@/config";
import { esquecerNome, lembrarNome, nomeLembrado } from "@/lib/identidade/nomeLembrado";
import { useChamada } from "@/stores/chamada";
import { EntradaModal } from "./EntradaModal";

vi.mock("@/lib/runtime", () => ({
  entrarComoVisitante: vi.fn(),
  entrarComConta: vi.fn(),
}));
vi.mock("@/lib/desktop/ponte", () => ({ obterPonte: () => null }));

const runtime = await import("@/lib/runtime");

describe("EntradaModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useChamada.setState({ autenticado: false, erroDeAutenticacao: null, entrandoSozinho: false });
    esquecerNome();
  });

  it("não aparece enquanto entra sozinho com o nome lembrado", () => {
    useChamada.setState({ entrandoSozinho: true });
    render(<EntradaModal />);
    expect(screen.queryByTestId("modal-entrada")).not.toBeInTheDocument();
  });

  it("a aba Configuração mostra os atalhos e deixa esquecer o nome", async () => {
    lembrarNome("marina");
    render(<EntradaModal />);
    await userEvent.click(screen.getByTestId("aba-configuracao"));
    expect(screen.getByTestId("configuracao-de-atalhos")).toBeInTheDocument();
    expect(screen.getByText("marina")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("esquecer-nome"));
    expect(nomeLembrado()).toBeNull();
    expect(screen.queryByTestId("esquecer-nome")).not.toBeInTheDocument();
  });

  it("a aba Configuração traz as opções de notificação", async () => {
    render(<EntradaModal />);
    await userEvent.click(screen.getByTestId("aba-configuracao"));
    expect(screen.getByTestId("notificacoes")).toBeInTheDocument();
    expect(screen.getByTestId("som-das-notificacoes")).toBeInTheDocument();
  });

  it("some assim que a sessão é aceita", () => {
    useChamada.setState({ autenticado: true });
    render(<EntradaModal />);
    expect(screen.queryByTestId("modal-entrada")).not.toBeInTheDocument();
  });

  it("entra como visitante e lembra o nome para a próxima vez", async () => {
    render(<EntradaModal />);
    await userEvent.type(screen.getByTestId("entrada-nome"), "marina");
    await userEvent.click(screen.getByTestId("botao-visitante"));
    expect(runtime.entrarComoVisitante).toHaveBeenCalledWith("marina");
    expect(localStorage.getItem(ARMAZENAMENTO.nome)).toBe("marina");
  });

  it("não entra com nome em branco", async () => {
    render(<EntradaModal />);
    await userEvent.type(screen.getByTestId("entrada-nome"), "   ");
    await userEvent.click(screen.getByTestId("botao-visitante"));
    expect(runtime.entrarComoVisitante).not.toHaveBeenCalled();
  });

  it("recusa senha curta antes de incomodar o servidor", async () => {
    render(<EntradaModal />);
    await userEvent.click(screen.getByText("Conta"));
    await userEvent.type(screen.getByTestId("entrada-usuario"), "marina");
    await userEvent.type(screen.getByTestId("entrada-senha"), "123");
    await userEvent.click(screen.getByTestId("botao-entrar"));
    expect(runtime.entrarComConta).not.toHaveBeenCalled();
  });

  it("no modo local também pede a confirmação e cria a conta", async () => {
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

  it("senhas diferentes não viram conta", async () => {
    render(<EntradaModal />);
    await userEvent.click(screen.getByText("Conta"));
    await userEvent.type(screen.getByTestId("entrada-usuario"), "ana");
    await userEvent.type(screen.getByTestId("entrada-senha"), "senha-boa-123");
    await userEvent.type(screen.getByTestId("entrada-senha-confirmacao"), "outra-senha-1");
    await userEvent.click(screen.getByTestId("botao-registrar"));
    expect(screen.getByTestId("erro-local")).toHaveTextContent(/não conferem/i);
    expect(runtime.entrarComConta).not.toHaveBeenCalled();
  });

  it("mostra o motivo quando o servidor recusa", async () => {
    useChamada.setState({ erroDeAutenticacao: "Senha incorreta." });
    render(<EntradaModal />);
    // The server warning appears in the Account tab; in local mode the home tab is
    // that of a guest.
    await userEvent.click(screen.getByText("Conta"));
    expect(screen.getByTestId("erro-autenticacao")).toHaveTextContent("Senha incorreta.");
  });
});

describe("modal reaberto pela engrenagem", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useChamada.setState({ autenticado: true, nome: "marina", erroDeAutenticacao: null });
  });

  it("fica fora do caminho enquanto ninguém pede", () => {
    render(<EntradaModal />);
    expect(screen.queryByTestId("modal-entrada")).not.toBeInTheDocument();
  });

  it("abre quando pedido, mesmo com sessão ativa", () => {
    render(<EntradaModal aberto aoFechar={() => {}} />);
    expect(screen.getByTestId("modal-entrada")).toBeInTheDocument();
    expect(screen.getByTestId("fechar-entrada")).toBeInTheDocument();
  });

  it("fecha sem reentrar quando o nome não mudou", async () => {
    const aoFechar = vi.fn();
    render(<EntradaModal aberto aoFechar={aoFechar} />);
    await userEvent.clear(screen.getByTestId("entrada-nome"));
    await userEvent.type(screen.getByTestId("entrada-nome"), "marina");
    await userEvent.click(screen.getByTestId("botao-visitante"));
    expect(runtime.entrarComoVisitante).not.toHaveBeenCalled();
    expect(aoFechar).toHaveBeenCalled();
  });

  it("troca o nome entrando de novo com ele", async () => {
    render(<EntradaModal aberto aoFechar={() => {}} />);
    await userEvent.clear(screen.getByTestId("entrada-nome"));
    await userEvent.type(screen.getByTestId("entrada-nome"), "ana");
    await userEvent.click(screen.getByTestId("botao-visitante"));
    expect(runtime.entrarComoVisitante).toHaveBeenCalledWith("ana");
  });
});
