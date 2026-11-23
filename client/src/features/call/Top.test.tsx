import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import type { Room, RoomSummary } from "@/types/signaling-internal";
import { Topo } from "./Top";

const PATIO: RoomSummary = {
  code: "PATIO",
  name: "Pátio",
  description: "",
  icon: "⌁",
  tipo: "voz",
  count: 1,
  participantes: [],
};
const ESTUDIO: RoomSummary = {
  code: "ESTUDIO",
  name: "Estúdio",
  description: "",
  icon: "◒",
  tipo: "voz",
  count: 0,
  participantes: [],
};
const NA_CHAMADA: Room = {
  code: "PATIO",
  name: "Pátio",
  description: "",
  icon: "⌁",
  tipo: "voz",
};

const montar = () => render(<Topo aoAvisar={() => {}} />);

describe("room header", () => {
  beforeEach(() => {
    useCall.setState({ sala: null, salaDeTexto: null, salas: [PATIO, ESTUDIO] });
    useChat.setState({
      deFora: false,
      sala: null,
      aberto: false,
      destacado: false,
      naoLidas: 0,
    });
  });

  it("no room, invites you to choose one", () => {
    montar();
    expect(screen.getByTestId("titulo-da-sala")).toHaveTextContent("Nenhuma sala");
    expect(screen.getByText(/escolha uma sala na barra lateral/i)).toBeInTheDocument();
  });

  it("spy voice room appears with name and invitation code hidden", () => {
    useChat.setState({ deFora: true, sala: "ESTUDIO" });
    montar();
    expect(screen.getByTestId("titulo-da-sala")).toHaveTextContent("Estúdio");
    expect(screen.getByText("sala de voz · lendo sem entrar")).toBeInTheDocument();
    expect(screen.queryByTestId("codigo-da-sala")).toBeNull();
  });

  it("reading another room from within a call, shows both", () => {
    useCall.setState({ sala: NA_CHAMADA });
    useChat.setState({ deFora: true, sala: "ESTUDIO" });
    montar();
    expect(screen.getByTestId("titulo-da-sala")).toHaveTextContent("Estúdio");
    expect(screen.getByText("sala de voz · na voz em Pátio")).toBeInTheDocument();
  });

  it("on the welcome screen the people action replaces the chat one, even with an active call", () => {
    useCall.setState({ sala: NA_CHAMADA });
    render(<Topo aoAvisar={() => {}} inicio />);
    expect(screen.getByTestId("acao-mobile-pessoas")).toBeInTheDocument();
  });

  it("in the call itself, it shows the code to invite", () => {
    useCall.setState({ sala: NA_CHAMADA });
    montar();
    expect(screen.getByTestId("titulo-da-sala")).toHaveTextContent("Pátio");
    expect(screen.getByText("sala de voz ativa")).toBeInTheDocument();
    expect(screen.getByTestId("codigo-da-sala")).toHaveTextContent("PATIO");
  });

  it("mobile: the brand opens the rooms drawer and people is the action outside the call", () => {
    const alternarMenu = vi.fn();
    const alternarPessoas = vi.fn();
    render(
      <Topo
        aoAvisar={() => {}}
        menuAberto
        aoAlternarMenu={alternarMenu}
        pessoasAbertas
        aoAlternarPessoas={alternarPessoas}
        pessoasOnline={7}
      />,
    );

    const menu = screen.getByTestId("abrir-menu");
    expect(menu).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(menu);
    expect(alternarMenu).toHaveBeenCalledOnce();

    const pessoas = screen.getByTestId("acao-mobile-pessoas");
    expect(pessoas).toHaveAttribute("aria-pressed", "true");
    expect(pessoas).toHaveTextContent("7");
    fireEvent.click(pessoas);
    expect(alternarPessoas).toHaveBeenCalledOnce();
    expect(screen.queryByTestId("acao-mobile-chat")).toBeNull();
  });

  it("mobile: inside the voice room the action becomes chat", () => {
    useCall.setState({ sala: NA_CHAMADA });
    render(<Topo aoAvisar={() => {}} />);

    expect(screen.queryByTestId("acao-mobile-pessoas")).toBeNull();
    const chat = screen.getByTestId("acao-mobile-chat");
    fireEvent.click(chat);
    expect(useChat.getState().aberto).toBe(true);

    fireEvent.click(chat);
    expect(useChat.getState().aberto).toBe(false);
  });
});
