import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import { usePeople } from "@/stores/people";
import type { ChatMessage } from "@/types/chat";
import type { Room } from "@/types/signaling-internal";
import { TextRoom } from "./TextRoom";

vi.mock("@/lib/chat/client", () => ({ closeTextRoom: vi.fn() }));
const chat = await import("@/lib/chat/client");

const ROOM: Room = {
  code: "MURAL",
  name: "Mural",
  description: "room de messageText",
  icon: "✎",
  tipo: "texto",
  podeConversar: true,
};

const message = (extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id: "m1",
  author: "marina",
  kind: "text",
  messageText: "primeira",
  createdAt: 1,
  pinnedAt: null,
  pinnedBy: null,
  attachment: null,
  ...extra,
});

function open({ room = {}, chat = {} }: { room?: Partial<Room>; chat?: object } = {}) {
  useCall.setState({
    mode: "server",
    authenticated: true,
    account: true,
    name: "marina",
    myId: "eu",
    room: null,
    textRoom: { ...ROOM, ...room },
    rooms: [
      {
        code: "MURAL",
        name: "Mural",
        description: "",
        icon: "✎",
        tipo: "texto",
        count: 1,
        podeConversar: room.podeConversar !== false,
      },
    ],
  });
  useChat.setState({
    open: false,
    outside: false,
    room: "MURAL",
    tab: "messages",
    messages: [message()],
    pinned: [],
    hasMore: false,
    loading: false,
    pending: [],
    notice: null,
    ...chat,
  });
}

describe("text room", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePeople.setState({ lists: {}, loading: {}, error: {} });
  });

  it("shows the chat in the center, with the name of the room and the composer", () => {
    open();
    render(<TextRoom />);
    expect(screen.getByTestId("text-room")).toBeInTheDocument();
    expect(screen.getByText("Mural")).toBeInTheDocument();
    expect(screen.getByText("primeira")).toBeInTheDocument();
    expect(screen.getByTestId("chat-field")).toBeInTheDocument();
  });

  it("respects permission to chat", () => {
    open({ room: { podeConversar: false } });
    render(<TextRoom />);
    expect(screen.getByTestId("chat-bloqueado")).toBeInTheDocument();
    expect(screen.queryByTestId("chat-field")).toBeNull();
  });

  it("close the text room using the top button, without leaving the call", async () => {
    open();
    render(<TextRoom />);
    await userEvent.click(screen.getByTestId("close-text-room"));
    expect(chat.closeTextRoom).toHaveBeenCalled();
  });

  it("the Pinned tab shows the pinned messages", async () => {
    open({
      chat: { pinned: [message({ id: "f1", messageText: "fixada", pinnedAt: 2, pinnedBy: "marina" })] },
    });
    render(<TextRoom />);
    await userEvent.click(screen.getByTestId("tab-pinned"));
    expect(screen.getByText("fixada")).toBeInTheDocument();
  });

});
