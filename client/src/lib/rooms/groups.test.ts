import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { STORAGE } from "@/config";
import type { RoomLayout } from "@/lib/rooms/layout";
import { useGroups } from "@/stores/groups";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";
import { connectGroups, requestGroups, saveGroups } from "./groups";

/**
 * Fake channel: saves what was sent and lets the test "receive".
 */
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

const LAYOUT: RoomLayout = {
  grupos: [{ id: "g1", nome: "Salas", salas: ["PATIO", "MURAL"] }],
  soltas: ["ESTUDIO"],
};

const cache = () => JSON.parse(localStorage.getItem(STORAGE.roomGroups) ?? "null");

describe("groups by channel", () => {
  let channel: ReturnType<typeof fakeChannel>;
  let disconnect: () => void;

  beforeAll(() => {
    channel = fakeChannel();
    disconnect = connectGroups({ channel });
  });
  beforeEach(() => {
    channel.sent.length = 0;
    localStorage.clear();
    useGroups.setState({ layout: null, canEdit: true, received: false });
  });

  it("saves the layout and the right to edit that the server sent", () => {
    channel.deliver({ type: "sala:grupos", layout: LAYOUT, podeEditar: false });
    expect(useGroups.getState()).toMatchObject({
      layout: LAYOUT,
      canEdit: false,
      received: true,
    });
    // The cache leaves the next opening with the right groups.
    expect(cache()).toEqual(LAYOUT);
  });

  it("server without groups does not clear cache", () => {
    localStorage.setItem(STORAGE.roomGroups, JSON.stringify(LAYOUT));
    channel.deliver({ type: "sala:grupos", layout: null, podeEditar: true });
    expect(useGroups.getState().layout).toBeNull();
    expect(cache()).toEqual(LAYOUT);
  });

  it("asks the server for the layout", () => {
    requestGroups();
    expect(channel.sent).toContainEqual({ type: "sala:grupos" });
  });

  it("saving sends the entire layout and is already valid on the screen", () => {
    saveGroups(LAYOUT);
    expect(channel.sent).toContainEqual({ type: "sala:grupos:salvar", layout: LAYOUT });
    expect(useGroups.getState().layout).toEqual(LAYOUT);
    expect(cache()).toEqual(LAYOUT);
  });

  it("without permission, saving does nothing", () => {
    useGroups.setState({ canEdit: false });
    saveGroups(LAYOUT);
    expect(channel.sent).toHaveLength(0);
    expect(useGroups.getState().layout).toBeNull();
    expect(cache()).toBeNull();
  });

  it("turning off stops listening", () => {
    disconnect();
    channel.deliver({ type: "sala:grupos", layout: LAYOUT, podeEditar: true });
    expect(useGroups.getState().layout).toBeNull();
  });
});
