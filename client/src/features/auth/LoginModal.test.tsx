import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ARMAZENAMENTO } from "@/config";
import { esquecerNome, lembrarNome, nomeLembrado } from "@/lib/identity/rememberedName";
import { useCall } from "@/stores/call";
import { EntradaModal } from "./LoginModal";

vi.mock("@/lib/runtime", () => ({
  entrarComoVisitante: vi.fn(),
  entrarComConta: vi.fn(),
}));
vi.mock("@/lib/desktop/bridge", () => ({ obterPonte: () => null }));

const runtime = await import("@/lib/runtime");

describe("EntradaModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useCall.setState({ autenticado: false, erroDeAutenticacao: null, entrandoSozinho: false });
    esquecerNome();
  });

  it("does not appear while logging in alone with name remembered", () => {
    useCall.setState({ entrandoSozinho: true });
    render(<EntradaModal />);
    expect(screen.queryByTestId("modal-entrada")).not.toBeInTheDocument();
  });

  it("the Configuration tab shows the shortcuts and lets you forget the name", async () => {
    lembrarNome("marina");
    render(<EntradaModal />);
    await userEvent.click(screen.getByTestId("aba-configuracao"));
    expect(screen.getByTestId("configuracao-de-atalhos")).toBeInTheDocument();
    expect(screen.getByText("marina")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("esquecer-nome"));
    expect(nomeLembrado()).toBeNull();
    expect(screen.queryByTestId("esquecer-nome")).not.toBeInTheDocument();
  });

  it("the Configuration tab brings notification options", async () => {
    render(<EntradaModal />);
    await userEvent.click(screen.getByTestId("aba-configuracao"));
    expect(screen.getByTestId("notificacoes")).toBeInTheDocument();
    expect(screen.getByTestId("som-das-notificacoes")).toBeInTheDocument();
  });

  it("disappears as soon as the session is accepted", () => {
    useCall.setState({ autenticado: true });
    render(<EntradaModal />);
    expect(screen.queryByTestId("modal-entrada")).not.toBeInTheDocument();
  });

  it("enter as a guest and remember the name for next time", async () => {
    render(<EntradaModal />);
    await userEvent.type(screen.getByTestId("entrada-nome"), "marina");
    await userEvent.click(screen.getByTestId("botao-visitante"));
    expect(runtime.entrarComoVisitante).toHaveBeenCalledWith("marina");
    expect(localStorage.getItem(ARMAZENAMENTO.nome)).toBe("marina");
  });

  it("do not enter a blank name", async () => {
    render(<EntradaModal />);
    await userEvent.type(screen.getByTestId("entrada-nome"), "   ");
    await userEvent.click(screen.getByTestId("botao-visitante"));
    expect(runtime.entrarComoVisitante).not.toHaveBeenCalled();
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
    useCall.setState({ erroDeAutenticacao: "Senha incorreta." });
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
    useCall.setState({ autenticado: true, nome: "marina", erroDeAutenticacao: null });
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

  it("closes without re-entering when name has not changed", async () => {
    const aoFechar = vi.fn();
    render(<EntradaModal aberto aoFechar={aoFechar} />);
    await userEvent.clear(screen.getByTestId("entrada-nome"));
    await userEvent.type(screen.getByTestId("entrada-nome"), "marina");
    await userEvent.click(screen.getByTestId("botao-visitante"));
    expect(runtime.entrarComoVisitante).not.toHaveBeenCalled();
    expect(aoFechar).toHaveBeenCalled();
  });

  it("change the name by entering it again", async () => {
    render(<EntradaModal aberto aoFechar={() => {}} />);
    await userEvent.clear(screen.getByTestId("entrada-nome"));
    await userEvent.type(screen.getByTestId("entrada-nome"), "ana");
    await userEvent.click(screen.getByTestId("botao-visitante"));
    expect(runtime.entrarComoVisitante).toHaveBeenCalledWith("ana");
  });
});
