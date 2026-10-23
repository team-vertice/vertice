import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useChamada } from "@/stores/chamada";
import { SenhaDaSalaModal } from "./SenhaDaSalaModal";

vi.mock("@/lib/runtime", () => ({ entrarNaSala: vi.fn() }));
vi.mock("@/lib/chat/cliente", () => ({ abrirSalaDeTexto: vi.fn() }));
const runtime = await import("@/lib/runtime");
const chat = await import("@/lib/chat/cliente");

const sala = {
  code: "ENSAIO",
  name: "Ensaio",
  description: "",
  icon: "🔒",
  count: 0,
  protegida: true,
};

describe("pedido de senha da sala", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useChamada.setState({ salaPedindoSenha: null, salas: [sala] });
  });

  it("fica fora do caminho enquanto nenhuma sala pede senha", () => {
    render(<SenhaDaSalaModal />);
    expect(screen.queryByTestId("modal-senha-da-sala")).not.toBeInTheDocument();
  });

  it("aparece com o nome da sala quando o servidor pede", () => {
    useChamada.getState().pedirSenhaDaSala("ENSAIO", false);
    render(<SenhaDaSalaModal />);
    expect(screen.getByTestId("modal-senha-da-sala")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: /Ensaio/ })).toBeInTheDocument();
    expect(screen.queryByTestId("senha-incorreta")).not.toBeInTheDocument();
  });

  it("entra na sala com a senha digitada", async () => {
    useChamada.getState().pedirSenhaDaSala("ENSAIO", false);
    render(<SenhaDaSalaModal />);
    await userEvent.type(screen.getByTestId("senha-para-entrar"), "segredo");
    await userEvent.click(screen.getByTestId("confirmar-senha-da-sala"));
    expect(runtime.entrarNaSala).toHaveBeenCalledWith("ENSAIO", "segredo");
  });

  it("sala de texto: abre o canal em vez de entrar na chamada", async () => {
    useChamada.setState({
      salaPedindoSenha: { codigo: "ENSAIO", tentativaErrada: false, texto: true },
    });
    render(<SenhaDaSalaModal />);
    await userEvent.type(screen.getByTestId("senha-para-entrar"), "segredo");
    await userEvent.click(screen.getByTestId("confirmar-senha-da-sala"));
    expect(chat.abrirSalaDeTexto).toHaveBeenCalledWith("ENSAIO", "segredo");
    expect(runtime.entrarNaSala).not.toHaveBeenCalled();
  });

  it("diz quando a senha estava errada e limpa o campo", () => {
    useChamada.getState().pedirSenhaDaSala("ENSAIO", true);
    render(<SenhaDaSalaModal />);
    expect(screen.getByTestId("senha-incorreta")).toBeInTheDocument();
    expect(screen.getByTestId("senha-para-entrar")).toHaveValue("");
  });

  it("some quando a entrada é aceita", () => {
    useChamada.getState().pedirSenhaDaSala("ENSAIO", false);
    render(<SenhaDaSalaModal />);
    act(() => useChamada.getState().fecharPedidoDeSenha());
    expect(screen.queryByTestId("modal-senha-da-sala")).not.toBeInTheDocument();
  });
});
