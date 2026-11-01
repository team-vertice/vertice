import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { SenhaDaSalaModal } from "./RoomPasswordModal";

vi.mock("@/lib/runtime", () => ({ entrarNaSala: vi.fn() }));
vi.mock("@/lib/chat/client", () => ({ openTextRoom: vi.fn() }));
const runtime = await import("@/lib/runtime");
const chat = await import("@/lib/chat/client");

const room = {
  code: "ENSAIO",
  name: "Ensaio",
  description: "",
  icon: "🔒",
  count: 0,
  protegida: true,
};

describe("room password request", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCall.setState({ salaPedindoSenha: null, salas: [room] });
  });

  it("stays out of the way while no room asks for a password", () => {
    render(<SenhaDaSalaModal />);
    expect(screen.queryByTestId("modal-senha-da-sala")).not.toBeInTheDocument();
  });

  it("appears with the name of the room when the server asks for it", () => {
    useCall.getState().pedirSenhaDaSala("ENSAIO", false);
    render(<SenhaDaSalaModal />);
    expect(screen.getByTestId("modal-senha-da-sala")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: /Ensaio/ })).toBeInTheDocument();
    expect(screen.queryByTestId("senha-incorreta")).not.toBeInTheDocument();
  });

  it("enter the room with the password entered", async () => {
    useCall.getState().pedirSenhaDaSala("ENSAIO", false);
    render(<SenhaDaSalaModal />);
    await userEvent.type(screen.getByTestId("senha-para-entrar"), "segredo");
    await userEvent.click(screen.getByTestId("confirmar-senha-da-sala"));
    expect(runtime.entrarNaSala).toHaveBeenCalledWith("ENSAIO", "segredo");
  });

  it("text room: open the channel instead of joining the call", async () => {
    useCall.setState({
      salaPedindoSenha: { codigo: "ENSAIO", tentativaErrada: false, texto: true },
    });
    render(<SenhaDaSalaModal />);
    await userEvent.type(screen.getByTestId("senha-para-entrar"), "segredo");
    await userEvent.click(screen.getByTestId("confirmar-senha-da-sala"));
    expect(chat.openTextRoom).toHaveBeenCalledWith("ENSAIO", "segredo");
    expect(runtime.entrarNaSala).not.toHaveBeenCalled();
  });

  it("tells you when the password was wrong and clears the field", () => {
    useCall.getState().pedirSenhaDaSala("ENSAIO", true);
    render(<SenhaDaSalaModal />);
    expect(screen.getByTestId("senha-incorreta")).toBeInTheDocument();
    expect(screen.getByTestId("senha-para-entrar")).toHaveValue("");
  });

  it("disappears when input is accepted", () => {
    useCall.getState().pedirSenhaDaSala("ENSAIO", false);
    render(<SenhaDaSalaModal />);
    act(() => useCall.getState().fecharPedidoDeSenha());
    expect(screen.queryByTestId("modal-senha-da-sala")).not.toBeInTheDocument();
  });
});
