import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import type { Room, RoomSummary } from "@/types/signaling-internal";
import { TopBar } from "./Top";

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

const montar = () => render(<TopBar onNotify={() => {}} />);

describe("room header", () => {
  beforeEach(() => {
    useCall.setState({ room: null, textRoom: null, rooms: [PATIO, ESTUDIO] });
    useChat.setState({
      outside: false,
      room: null,
      open: false,
      detached: false,
      unread: 0,
    });
  });

  it("no room, invites you to choose one", () => {
    montar();
    expect(screen.getByTestId("room-title")).toHaveTextContent("Nenhuma sala");
    expect(screen.getByText(/escolha uma sala na barra lateral/i)).toBeInTheDocument();
  });

  it("spy voice room appears with name and invitation code hidden", () => {
    useChat.setState({ outside: true, room: "ESTUDIO" });
    montar();
    expect(screen.getByTestId("room-title")).toHaveTextContent("Estúdio");
    expect(screen.getByText("sala de voz · lendo sem entrar")).toBeInTheDocument();
    expect(screen.queryByTestId("room-code")).toBeNull();
  });

  it("reading another room from within a call, shows both", () => {
    useCall.setState({ room: NA_CHAMADA });
    useChat.setState({ outside: true, room: "ESTUDIO" });
    montar();
    expect(screen.getByTestId("room-title")).toHaveTextContent("Estúdio");
    expect(screen.getByText("sala de voz · na voz em Pátio")).toBeInTheDocument();
  });

  it("on the welcome screen the people action replaces the chat one, even with an active call", () => {
    useCall.setState({ room: NA_CHAMADA });
    render(<TopBar onNotify={() => {}} home />);
    expect(screen.getByTestId("mobile-people-action")).toBeInTheDocument();
  });

  it("in the call itself, it shows the code to invite", () => {
    useCall.setState({ room: NA_CHAMADA });
    montar();
    expect(screen.getByTestId("room-title")).toHaveTextContent("Pátio");
    expect(screen.getByText("sala de voz ativa")).toBeInTheDocument();
    expect(screen.getByTestId("room-code")).toHaveTextContent("PATIO");
  });

  it("mobile: the brand opens the rooms drawer and people is the action outside the call", () => {
    const alternarMenu = vi.fn();
    const alternarPessoas = vi.fn();
    render(
      <TopBar
        onNotify={() => {}}
        menuOpen
        onToggleMenu={alternarMenu}
        peopleOpen
        onTogglePeople={alternarPessoas}
        peopleOnline={7}
      />,
    );

    const menu = screen.getByTestId("open-menu");
    expect(menu).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(menu);
    expect(alternarMenu).toHaveBeenCalledOnce();

    const pessoas = screen.getByTestId("mobile-people-action");
    expect(pessoas).toHaveAttribute("aria-pressed", "true");
    expect(pessoas).toHaveTextContent("7");
    fireEvent.click(pessoas);
    expect(alternarPessoas).toHaveBeenCalledOnce();
    expect(screen.queryByTestId("mobile-chat-action")).toBeNull();
  });

  it("mobile: inside the voice room the action becomes chat", () => {
    useCall.setState({ room: NA_CHAMADA });
    render(<TopBar onNotify={() => {}} />);

    expect(screen.queryByTestId("mobile-people-action")).toBeNull();
    const chat = screen.getByTestId("mobile-chat-action");
    fireEvent.click(chat);
    expect(useChat.getState().open).toBe(true);

    fireEvent.click(chat);
    expect(useChat.getState().open).toBe(false);
  });
});
