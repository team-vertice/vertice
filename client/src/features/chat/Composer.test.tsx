// The autocomplete of `@` in the composer: the list comes from whoever sees the channel,
// arrows choose, Enter completes (instead of send) and Esc closes.
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { useCommands } from "@/stores/commands";
import { useChat } from "@/stores/chat";
import { usePeople } from "@/stores/people";
import { Composer } from "./Composer";

vi.mock("@/lib/chat/client", () => ({
  sendText: vi.fn(),
  uploadFile: vi.fn(),
}));
vi.mock("@/lib/rooms/people", () => ({ requestPeople: vi.fn() }));
vi.mock("@/lib/rooms/commands", () => ({ requestCommands: vi.fn() }));

const chat = await import("@/lib/chat/client");
const people = await import("@/lib/rooms/people");
const comandos = await import("@/lib/rooms/commands");

const PEOPLE = [
  { userName: "marina", displayName: "Marina Costa", online: true },
  { userName: "zeca", online: true },
];

function open(list = PEOPLE) {
  useCall.setState({
    mode: "server",
    authenticated: true,
    account: true,
    name: "eu",
    myId: "eu",
    room: null,
    textRoom: null,
    rooms: [
      {
        code: "MURAL",
        roomName: "Mural",
        description: "",
        icon: "✎",
        kind: "text",
        count: 1,
        canChat: true,
      },
    ],
  });
  useChat.setState({ open: true, room: "MURAL", outside: false });
  usePeople.setState({ lists: { MURAL: list }, loading: {}, error: {} });
}

describe("mentions in the composer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePeople.setState({ lists: {}, loading: {}, error: {} });
    open();
  });

  it("opens the list by typing @ and completes with Enter without sending", async () => {
    render(<Composer />);
    const field = screen.getByTestId("chat-field");

    await userEvent.type(field, "oi @ma");

    expect(screen.getByTestId("mentions")).toBeInTheDocument();
    expect(screen.getByTestId("mention-marina")).toHaveTextContent("Marina Costa");
    // The list is requested from the server the first time (the channel may not be in the store).
    expect(people.requestPeople).toHaveBeenCalledWith("MURAL");

    await userEvent.keyboard("{Enter}");

    expect(field).toHaveValue("oi @marina ");
    expect(chat.sendText).not.toHaveBeenCalled();
    expect(screen.queryByTestId("mentions")).toBeNull();
  });

  it("the arrows choose and the click also completes", async () => {
    open([...PEOPLE, { userName: "caio", displayName: "Caio", online: false }]);
    render(<Composer />);
    const field = screen.getByTestId("chat-field");

    await userEvent.type(field, "@");
    expect(screen.getAllByRole("option")).toHaveLength(3);
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-selected", "true");

    await userEvent.click(screen.getByTestId("mention-caio"));
    expect(field).toHaveValue("@caio ");
  });

  it("Esc closes the list and Enter sends again", async () => {
    render(<Composer />);
    const field = screen.getByTestId("chat-field");

    await userEvent.type(field, "oi @ma");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByTestId("mentions")).toBeNull();

    await userEvent.keyboard("{Enter}");
    expect(chat.sendText).toHaveBeenCalledWith("oi @ma");
  });

  it("with no one on the list, typing @ doesn't open anything", async () => {
    open([]);
    render(<Composer />);
    await userEvent.type(screen.getByTestId("chat-field"), "oi @ma");
    expect(screen.queryByTestId("mentions")).toBeNull();
  });
});

describe("bot commands in the composer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePeople.setState({ lists: {}, loading: {}, error: {} });
    useCommands.setState({
      lists: {
        MURAL: [
          {
            id: "b1",
            userName: "musica",
            displayName: "Música",
            prefix: "!",
            commands: [
              { commandName: "tocar", description: "toca uma faixa" },
              { commandName: "parar" },
            ],
          },
        ],
      },
      loading: {},
    });
    open();
  });

  it("asks for the room commands as soon as the chat opens", () => {
    render(<Composer />);
    expect(comandos.requestCommands).toHaveBeenCalledWith("MURAL");
  });

  it("asks again when a prefix is typed with an empty store", async () => {
    vi.clearAllMocks();
    useCommands.setState({ lists: {}, loading: {} });
    render(<Composer />);
    await userEvent.type(screen.getByTestId("chat-field"), "!");
    expect(comandos.requestCommands).toHaveBeenCalledWith("MURAL");
  });

  it("opens the list at `!` and completes with Enter without sending", async () => {
    render(<Composer />);
    const field = screen.getByTestId("chat-field");

    await userEvent.type(field, "!to");

    expect(screen.getByTestId("commands")).toBeInTheDocument();
    expect(screen.getByTestId("command-tocar")).toHaveTextContent("!tocar");
    expect(screen.getByTestId("command-tocar")).toHaveTextContent("toca uma faixa");
    // The list is requested from the server: a bot may have connected since the last time.
    expect(comandos.requestCommands).toHaveBeenCalledWith("MURAL");

    await userEvent.keyboard("{Enter}");

    expect(field).toHaveValue("!tocar ");
    expect(chat.sendText).not.toHaveBeenCalled();
    expect(screen.queryByTestId("commands")).toBeNull();
  });

  it("the click also completes and maintains what came after", async () => {
    render(<Composer />);
    const field = screen.getByTestId("chat-field");

    await userEvent.type(field, "!to triste");
    // After the first space there is no more command: the list does not appear.
    expect(screen.queryByTestId("commands")).toBeNull();

    await userEvent.clear(field);
    await userEvent.type(field, "!");
    await userEvent.click(screen.getByTestId("command-parar"));
    expect(field).toHaveValue("!parar ");
  });

  it("without bot in the channel, `!` doesn’t open anything", async () => {
    useCommands.setState({ lists: {}, loading: {} });
    render(<Composer />);
    await userEvent.type(screen.getByTestId("chat-field"), "!to");
    expect(screen.queryByTestId("commands")).toBeNull();
  });
});
