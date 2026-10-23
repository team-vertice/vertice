import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useChamada } from "@/stores/chamada";
import { CriarSalaModal } from "./CriarSalaModal";

vi.mock("@/lib/runtime", () => ({ criarSala: vi.fn() }));
const runtime = await import("@/lib/runtime");

describe("criação de sala", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Conta de servidor: o modo local e o convidado criam sala sempre temporária.
    useChamada.setState({ modo: "servidor", conta: true });
  });

  it("cria sem senha quando não se pede senha", async () => {
    render(<CriarSalaModal aberto aoFechar={() => {}} />);
    await userEvent.click(screen.getByTestId("confirmar-nova-sala"));
    expect(runtime.criarSala).toHaveBeenCalledWith({
      nome: undefined,
      tipo: "voz",
      codigo: undefined,
      senha: undefined,
      temporaria: false,
    });
  });

  it("o campo de senha só aparece quando pedido", async () => {
    render(<CriarSalaModal aberto aoFechar={() => {}} />);
    expect(screen.queryByTestId("senha-da-nova-sala")).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId("sala-com-senha"));
    expect(screen.getByTestId("senha-da-nova-sala")).toBeInTheDocument();
  });

  it("não cria sala com senha curta demais", async () => {
    render(<CriarSalaModal aberto aoFechar={() => {}} />);
    await userEvent.click(screen.getByTestId("sala-com-senha"));
    await userEvent.type(screen.getByTestId("senha-da-nova-sala"), "abc");
    expect(screen.getByTestId("confirmar-nova-sala")).toBeDisabled();
    expect(screen.getByTestId("senha-curta")).toBeInTheDocument();
    expect(runtime.criarSala).not.toHaveBeenCalled();
  });

  it("leva nome e marca temporária", async () => {
    render(<CriarSalaModal aberto aoFechar={() => {}} />);
    await userEvent.type(screen.getByTestId("nome-da-nova-sala"), "Sala do Cesar");
    await userEvent.click(screen.getByTestId("sala-temporaria"));
    await userEvent.click(screen.getByTestId("confirmar-nova-sala"));
    expect(runtime.criarSala).toHaveBeenCalledWith({
      nome: "Sala do Cesar",
      tipo: "voz",
      codigo: undefined,
      senha: undefined,
      temporaria: true,
    });
  });

  it("convidado não escolhe: a sala já nasce temporária", async () => {
    useChamada.setState({ modo: "servidor", conta: false });
    render(<CriarSalaModal aberto aoFechar={() => {}} />);
    const caixa = screen.getByTestId("sala-temporaria");
    expect(caixa).toBeChecked();
    expect(caixa).toBeDisabled();
    await userEvent.click(screen.getByTestId("confirmar-nova-sala"));
    expect(runtime.criarSala).toHaveBeenCalledWith({
      nome: undefined,
      tipo: "voz",
      codigo: undefined,
      senha: undefined,
      temporaria: true,
    });
  });

  it("sala de texto avisa o tipo ao servidor", async () => {
    render(<CriarSalaModal aberto aoFechar={() => {}} />);
    await userEvent.click(screen.getByTestId("sala-tipo-texto"));
    await userEvent.type(screen.getByTestId("nome-da-nova-sala"), "Mural");
    await userEvent.click(screen.getByTestId("confirmar-nova-sala"));
    expect(runtime.criarSala).toHaveBeenCalledWith({
      nome: "Mural",
      tipo: "texto",
      codigo: undefined,
      senha: undefined,
      temporaria: false,
    });
  });

  it("sala de texto não é temporária: a caixa fica travada e desmarcada", async () => {
    render(<CriarSalaModal aberto aoFechar={() => {}} />);
    await userEvent.click(screen.getByTestId("sala-tipo-texto"));
    const caixa = screen.getByTestId("sala-temporaria");
    expect(caixa).not.toBeChecked();
    expect(caixa).toBeDisabled();
  });

  it("convidado não cria sala de texto (não teria como apagar)", () => {
    useChamada.setState({ modo: "servidor", conta: false });
    render(<CriarSalaModal aberto aoFechar={() => {}} />);
    expect(screen.getByTestId("sala-tipo-texto")).toBeDisabled();
  });

  it("leva código e senha para o servidor", async () => {
    const aoFechar = vi.fn();
    render(<CriarSalaModal aberto aoFechar={aoFechar} />);
    await userEvent.type(screen.getByTestId("codigo-da-nova-sala"), "ensaio");
    await userEvent.click(screen.getByTestId("sala-com-senha"));
    await userEvent.type(screen.getByTestId("senha-da-nova-sala"), "segredo");
    await userEvent.click(screen.getByTestId("confirmar-nova-sala"));
    expect(runtime.criarSala).toHaveBeenCalledWith({
      nome: undefined,
      tipo: "voz",
      codigo: "ensaio",
      senha: "segredo",
      temporaria: false,
    });
    expect(aoFechar).toHaveBeenCalled();
  });
});
