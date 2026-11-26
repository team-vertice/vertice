// Bot commands on the client: ask the server, save by room and forget
// when the room disappears. The dummy channel imitates the signaling socket.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { useCommands } from "@/stores/commands";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";
import { connectCommands, requestCommands } from "./commands";

function fakeChannel() {
  let listener: ((m: ServerMessage) => void) | null = null;
  const sent: ClientMessage[] = [];
  return {
    sent: sent,
    onMessage: (f: (m: ServerMessage) => void) => {
      listener = f;
      return () => (listener = null);
    },
    send: (m: ClientMessage) => sent.push(m),
    deliver: (m: ServerMessage) => listener?.(m),
  };
}

const BOTS = [
  {
    id: "b1",
    userName: "musica",
    displayName: "Música",
    prefix: "!",
    commands: [{ commandName: "tocar", description: "toca uma faixa" }],
  },
];

describe("channel bot commands", () => {
  let channel: ReturnType<typeof fakeChannel>;
  let disconnect: () => void;

  beforeAll(() => {
    channel = fakeChannel();
    disconnect = connectCommands({ channel });
  });
  beforeEach(() => {
    channel.sent.length = 0;
    useCommands.setState({ lists: {}, loading: {} });
  });

  it("asks for and stores the response", () => {
    requestCommands("MURAL");
    expect(channel.sent).toEqual([{ type: "room:commands", code: "MURAL" }]);
    expect(useCommands.getState().loading.MURAL).toBe(true);

    channel.deliver({ type: "room:commands", code: "MURAL", bots: BOTS });
    expect(useCommands.getState().lists.MURAL).toEqual(BOTS);
    expect(useCommands.getState().loading.MURAL).toBe(false);
  });

  it("asks again each time it is opened (the list changes when a bot connects)", () => {
    requestCommands("MURAL");
    channel.deliver({ type: "room:commands", code: "MURAL", bots: BOTS });
    requestCommands("MURAL");
    expect(channel.sent).toHaveLength(2);
  });

  it("sends a request made before the connection when it opens", () => {
    disconnect();
    channel.sent.length = 0;
    requestCommands("MURAL");
    expect(channel.sent).toHaveLength(0);
    disconnect = connectCommands({ channel });
    expect(channel.sent).toEqual([{ type: "room:commands", code: "MURAL" }]);
  });

  it("no room or no connection, sends nothing", () => {
    requestCommands("");
    expect(channel.sent).toHaveLength(0);
    disconnect();
    requestCommands("MURAL");
    expect(channel.sent).toHaveLength(0);
    disconnect = connectCommands({ channel });
  });

  it("a deleted room takes the commands with it", () => {
    channel.deliver({ type: "room:commands", code: "MURAL", bots: BOTS });
    channel.deliver({ type: "room-deleted", code: "MURAL", message: "" });
    expect(useCommands.getState().lists.MURAL).toBeUndefined();
  });

  it("logging out of your account forgets everything", () => {
    channel.deliver({ type: "room:commands", code: "MURAL", bots: BOTS });
    useCommands.getState().clear();
    expect(useCommands.getState().lists).toEqual({});
  });
});
