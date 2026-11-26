// The mention in the chat: green in the text and highlighted in the entire message when it is with
// you. The list of who can be mentioned comes from those who view the channel.
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import { usePeople } from "@/stores/people";
import type { ChatMessage } from "@/types/chat";
import { ChatItem } from "./ChatItem";

vi.mock("@/lib/chat/client", () => ({
  deleteMessage: vi.fn(),
  pin: vi.fn(),
  fileUrl: (url: string) => `http://srv${url}`,
}));

const QUEM_VE = [
  { userName: "marina", displayName: "Marina Costa", online: true },
  { userName: "zeca", displayName: "zeca", online: true },
];

const message = (text: string): ChatMessage => ({
  id: "m1",
  author: "marina",
  kind: "text",
  messageText: text,
  createdAt: 1,
  pinnedAt: null,
  pinnedBy: null,
  attachment: null,
});

function open(text: string, { sou = "zeca" } = {}) {
  useCall.setState({
    name: sou === "zeca" ? "zeca" : "Marina Costa",
    profile: {
      id: `conta-${sou}`,
      userName: sou,
      displayName: sou === "zeca" ? "zeca" : "Marina Costa",
      owner: false,
      guest: false,
      roles: [],
      permissions: [],
    },
  });
  useChat.setState({ room: "PATIO" });
  usePeople.setState({
    lists: { PATIO: QUEM_VE },
    loading: {},
    error: {},
  });
  render(<ChatItem message={message(text)} />);
}

describe("mention in chat", () => {
  beforeEach(() => {
    usePeople.setState({ lists: {}, loading: {}, error: {} });
  });

  it("colors the mention of another person green, without highlighting the message", () => {
    open("oi @marina, tudo bem?");
    const realce = screen.getByTestId("mention-in-text-other");
    expect(realce).toHaveTextContent("@marina");
    expect(screen.getByTestId("item-m1")).not.toHaveAttribute("data-mention");
  });

  it("the mention of me is highlighted, and the whole message too", () => {
    open("@zeca olha isso");
    expect(screen.getByTestId("mention-in-text-mine")).toHaveTextContent("@zeca");
    expect(screen.getByTestId("item-m1")).toHaveAttribute("data-mention", "yes");
  });

  it("handwritten display name also sticks with me", () => {
    open("@marina costa oi", { sou: "marina" });
    expect(screen.getByTestId("item-m1")).toHaveAttribute("data-mention", "yes");
  });

  it("whoever is not in the channel (or a loose @) remains as regular text", () => {
    open("oi @ninguem e @");
    expect(screen.queryByTestId("mention-in-text-other")).toBeNull();
    expect(screen.getByTestId("item-m1")).not.toHaveAttribute("data-mention");
  });

  it("nothing is mentioned inside the code", () => {
    open("veja `@marina`");
    expect(screen.queryByTestId("mention-in-text-other")).toBeNull();
  });
});

describe("bot badge", () => {
  const doBot = (): ChatMessage => ({
    ...message("tocando agora"),
    author: "Rádio",
    authorId: "bot-1",
    authorIsBot: true,
  });

  it("bot message shows BOT next to name", () => {
    render(<ChatItem message={doBot()} />);
    expect(screen.getByTestId("bot-m1")).toHaveTextContent("BOT");
  });

  it("message from person does not show badge", () => {
    render(<ChatItem message={message("oi")} />);
    expect(screen.queryByTestId("bot-m1")).toBeNull();
  });
});
