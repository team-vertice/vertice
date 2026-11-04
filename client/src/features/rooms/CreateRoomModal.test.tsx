import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { CriarSalaModal } from "./CreateRoomModal";

vi.mock("@/lib/runtime", () => ({ createRoom: vi.fn() }));
const runtime = await import("@/lib/runtime");

describe("room creation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Account (server or local): permanent by default. Guest: always temporary.
    useCall.setState({ modo: "servidor", conta: true });
  });

  it("creates without password when no password is requested", async () => {
    render(<CriarSalaModal aberto aoFechar={() => {}} />);
    await userEvent.click(screen.getByTestId("confirmar-nova-sala"));
    expect(runtime.createRoom).toHaveBeenCalledWith({
      nome: undefined,
      tipo: "voz",
      codigo: undefined,
      senha: undefined,
      temporaria: false,
    });
  });

  it("the password field only appears when requested", async () => {
    render(<CriarSalaModal aberto aoFechar={() => {}} />);
    expect(screen.queryByTestId("senha-da-nova-sala")).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId("sala-com-senha"));
    expect(screen.getByTestId("senha-da-nova-sala")).toBeInTheDocument();
  });

  it("does not create a room with a password that is too short", async () => {
    render(<CriarSalaModal aberto aoFechar={() => {}} />);
    await userEvent.click(screen.getByTestId("sala-com-senha"));
    await userEvent.type(screen.getByTestId("senha-da-nova-sala"), "abc");
    expect(screen.getByTestId("confirmar-nova-sala")).toBeDisabled();
    expect(screen.getByTestId("senha-curta")).toBeInTheDocument();
    expect(runtime.createRoom).not.toHaveBeenCalled();
  });

  it("takes name and temporary flag", async () => {
    render(<CriarSalaModal aberto aoFechar={() => {}} />);
    await userEvent.type(screen.getByTestId("nome-da-nova-sala"), "Sala do Cesar");
    await userEvent.click(screen.getByTestId("sala-temporaria"));
    await userEvent.click(screen.getByTestId("confirmar-nova-sala"));
    expect(runtime.createRoom).toHaveBeenCalledWith({
      nome: "Sala do Cesar",
      tipo: "voz",
      codigo: undefined,
      senha: undefined,
      temporaria: true,
    });
  });

  it("local account can choose a permanent voice room", async () => {
    useCall.setState({ modo: "local", conta: true });
    render(<CriarSalaModal aberto aoFechar={() => {}} />);
    const caixa = screen.getByTestId("sala-temporaria");
    expect(caixa).not.toBeChecked();
    expect(caixa).not.toBeDisabled();
    await userEvent.click(screen.getByTestId("confirmar-nova-sala"));
    expect(runtime.createRoom).toHaveBeenCalledWith({
      nome: undefined,
      tipo: "voz",
      codigo: undefined,
      senha: undefined,
      temporaria: false,
    });
  });

  it("guest does not choose: the room is already temporary", async () => {    useCall.setState({ modo: "servidor", conta: false });
    render(<CriarSalaModal aberto aoFechar={() => {}} />);
    const caixa = screen.getByTestId("sala-temporaria");
    expect(caixa).toBeChecked();
    expect(caixa).toBeDisabled();
    await userEvent.click(screen.getByTestId("confirmar-nova-sala"));
    expect(runtime.createRoom).toHaveBeenCalledWith({
      nome: undefined,
      tipo: "voz",
      codigo: undefined,
      senha: undefined,
      temporaria: true,
    });
  });

  it("text room notifies the guy to the server", async () => {
    render(<CriarSalaModal aberto aoFechar={() => {}} />);
    await userEvent.click(screen.getByTestId("sala-tipo-texto"));
    await userEvent.type(screen.getByTestId("nome-da-nova-sala"), "Mural");
    await userEvent.click(screen.getByTestId("confirmar-nova-sala"));
    expect(runtime.createRoom).toHaveBeenCalledWith({
      nome: "Mural",
      tipo: "texto",
      codigo: undefined,
      senha: undefined,
      temporaria: false,
    });
  });

  it("text room is not temporary: the box is locked and unchecked", async () => {
    render(<CriarSalaModal aberto aoFechar={() => {}} />);
    await userEvent.click(screen.getByTestId("sala-tipo-texto"));
    const caixa = screen.getByTestId("sala-temporaria");
    expect(caixa).not.toBeChecked();
    expect(caixa).toBeDisabled();
  });

  it("guest does not create text room (no way to delete it)", () => {
    useCall.setState({ modo: "servidor", conta: false });
    render(<CriarSalaModal aberto aoFechar={() => {}} />);
    expect(screen.getByTestId("sala-tipo-texto")).toBeDisabled();
  });

  it("takes code and password to the server", async () => {
    const aoFechar = vi.fn();
    render(<CriarSalaModal aberto aoFechar={aoFechar} />);
    await userEvent.type(screen.getByTestId("codigo-da-nova-sala"), "ensaio");
    await userEvent.click(screen.getByTestId("sala-com-senha"));
    await userEvent.type(screen.getByTestId("senha-da-nova-sala"), "segredo");
    await userEvent.click(screen.getByTestId("confirmar-nova-sala"));
    expect(runtime.createRoom).toHaveBeenCalledWith({
      nome: undefined,
      tipo: "voz",
      codigo: "ensaio",
      senha: "segredo",
      temporaria: false,
    });
    expect(aoFechar).toHaveBeenCalled();
  });
});
