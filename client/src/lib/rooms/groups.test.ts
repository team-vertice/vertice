import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { STORAGE } from "@/config";
import type { RoomLayout } from "@/lib/rooms/layout";
import { useGroups } from "@/stores/groups";
import type { ClientMessage, ServerMessage } from "@/types/signaling";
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
  groups: [{ id: "g1", groupName: "Salas", rooms: ["PATIO", "MURAL"] }],
  loose: ["ESTUDIO"],
};

const cache = () => JSON.parse(localStorage.getItem(STORAGE.roomGroups) ?? "null");
const legacy = (layout: RoomLayout) => ({
  grupos: layout.groups.map((group) => ({
    id: group.id,
    nome: group.groupName,
    salas: group.rooms,
  })),
  soltas: layout.loose,
});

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
    channel.deliver({ type: "room:groups", layout: LAYOUT, canEdit: false });
    expect(useGroups.getState()).toMatchObject({
      layout: LAYOUT,
      canEdit: false,
      received: true,
    });
    // The cache leaves the next opening with the right groups.
    expect(cache()).toEqual(legacy(LAYOUT));
  });

  it("server without groups does not clear cache", () => {
    localStorage.setItem(STORAGE.roomGroups, JSON.stringify(legacy(LAYOUT)));
    channel.deliver({ type: "room:groups", layout: null, canEdit: true });
    expect(useGroups.getState().layout).toBeNull();
    expect(cache()).toEqual(legacy(LAYOUT));
  });

  it("asks the server for the layout", () => {
    requestGroups();
    expect(channel.sent).toContainEqual({ type: "room:groups" });
  });

  it("saving sends the entire layout and is already valid on the screen", () => {
    saveGroups(LAYOUT);
    expect(channel.sent).toContainEqual({ type: "room:groups:save", layout: LAYOUT });
    expect(useGroups.getState().layout).toEqual(LAYOUT);
    expect(cache()).toEqual(legacy(LAYOUT));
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
    channel.deliver({ type: "room:groups", layout: LAYOUT, canEdit: true });
    expect(useGroups.getState().layout).toBeNull();
  });
});
