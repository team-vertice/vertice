import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { subscribeWhatsNewOpen } from "@/features/whats-new/open";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import { useLocalVpn } from "@/stores/localVpn";
import type { Room, RoomSummary } from "@/types/signaling";
import { TopBar } from "./Top";

const PATIO: RoomSummary = {
  code: "PATIO",
  roomName: "Pátio",
  description: "",
  icon: "⌁",
  kind: "voice",
  count: 1,
  participants: [],
};
const ESTUDIO: RoomSummary = {
  code: "ESTUDIO",
  roomName: "Estúdio",
  description: "",
  icon: "◒",
  kind: "voice",
  count: 0,
  participants: [],
};
const NA_CHAMADA: Room = {
  code: "PATIO",
  roomName: "Pátio",
  description: "",
  icon: "⌁",
  kind: "voice",
};

const mount = () => render(<TopBar onNotify={() => {}} />);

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
    useLocalVpn.setState({
      mode: "off",
      phase: "off",
      roomName: null,
      password: "",
    });
  });

  it("no room, invites you to choose one", () => {
    mount();
    expect(screen.getByTestId("room-title")).toHaveTextContent("Nenhuma sala");
    expect(screen.getByText(/escolha uma sala na barra lateral/i)).toBeInTheDocument();
  });

  it("spy voice room appears with name and invitation code hidden", () => {
    useChat.setState({ outside: true, room: "ESTUDIO" });
    mount();
    expect(screen.getByTestId("room-title")).toHaveTextContent("Estúdio");
    expect(screen.getByText("sala de voz · lendo sem entrar")).toBeInTheDocument();
    expect(screen.queryByTestId("room-code")).toBeNull();
  });

  it("reading another room from within a call, shows both", () => {
    useCall.setState({ room: NA_CHAMADA });
    useChat.setState({ outside: true, room: "ESTUDIO" });
    mount();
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
    mount();
    expect(screen.getByTestId("room-title")).toHaveTextContent("Pátio");
    expect(screen.getByText("sala de voz ativa")).toBeInTheDocument();
    expect(screen.getByTestId("room-code")).toHaveTextContent("PATIO");
  });

  it("copies a vertice:// invite when the local VPN is active", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    useLocalVpn.setState({
      mode: "host",
      phase: "connected",
      roomName: "479193c729f0f2f8.nuuvia.vpn",
      password: "",
    });
    useCall.setState({ room: NA_CHAMADA });
    mount();
    const invite = screen.getByTitle("Copiar convite");
    fireEvent.click(invite);
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        "vertice://479193c729f0f2f8.nuuvia.vpn/PATIO",
      ),
    );
  });

  it("web: the newspaper button opens the release notes", () => {
    const open = vi.fn();
    const unsubscribe = subscribeWhatsNewOpen(open);
    mount();
    const button = screen.getByTestId("whats-new-open");
    expect(button).toHaveAttribute("aria-label", "Novidades");
    fireEvent.click(button);
    expect(open).toHaveBeenCalledOnce();
    unsubscribe();
  });

  it("mobile: the brand opens the rooms drawer and people is the action outside the call", () => {
    const alternarMenu = vi.fn();
    const togglePeople = vi.fn();
    render(
      <TopBar
        onNotify={() => {}}
        menuOpen
        onToggleMenu={alternarMenu}
        peopleOpen
        onTogglePeople={togglePeople}
        peopleOnline={7}
      />,
    );

    const menu = screen.getByTestId("open-menu");
    expect(menu).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(menu);
    expect(alternarMenu).toHaveBeenCalledOnce();

    const people = screen.getByTestId("mobile-people-action");
    expect(people).toHaveAttribute("aria-pressed", "true");
    expect(people).toHaveTextContent("7");
    fireEvent.click(people);
    expect(togglePeople).toHaveBeenCalledOnce();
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
