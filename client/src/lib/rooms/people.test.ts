import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { usePeople } from "@/stores/people";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";
import { connectPeople, requestPeople } from "./people";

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

describe("list of who views the channel", () => {
  let channel: ReturnType<typeof fakeChannel>;
  let disconnect: () => void;

  beforeAll(() => {
    channel = fakeChannel();
    disconnect = connectPeople({ channel });
  });
  beforeEach(() => {
    channel.sent.length = 0;
    usePeople.setState({ lists: {}, loading: {}, error: {} });
  });

  it("asks for the list and saves the answer", () => {
    requestPeople("MURAL");
    expect(channel.sent).toEqual([{ type: "sala:pessoas", code: "MURAL" }]);
    expect(usePeople.getState().loading.MURAL).toBe(true);

    channel.deliver({
      type: "sala:pessoas",
      code: "MURAL",
      pessoas: [{ usuario: "ana", online: true }],
    });
    expect(usePeople.getState().lists.MURAL).toEqual([{ usuario: "ana", online: true }]);
    expect(usePeople.getState().loading.MURAL).toBe(false);

    // You already have a list: the server notifies you of changes, you don't need to ask again.
    requestPeople("MURAL");
    expect(channel.sent).toHaveLength(1);
  });

  it("force re-asks even when the list already exists", () => {
    channel.deliver({
      type: "sala:pessoas",
      code: "MURAL",
      pessoas: [{ usuario: "ana", online: true }],
    });
    channel.sent.length = 0;
    requestPeople("MURAL", { force: true });
    expect(channel.sent).toEqual([{ type: "sala:pessoas", code: "MURAL" }]);
    // The list stays on screen while the response is on the way.
    expect(usePeople.getState().lists.MURAL).toHaveLength(1);
  });

  it("presence notice replaces the old list", () => {
    channel.deliver({
      type: "sala:pessoas",
      code: "MURAL",
      pessoas: [{ usuario: "ana", online: true }],
    });
    channel.deliver({
      type: "sala:pessoas",
      code: "MURAL",
      pessoas: [{ usuario: "ana", online: false }],
    });
    expect(usePeople.getState().lists.MURAL).toEqual([{ usuario: "ana", online: false }]);
  });

  it("error is saved and the next request tries again", () => {
    channel.deliver({ type: "sala:pessoas", code: "MURAL", pessoas: [], erro: "falhou" });
    expect(usePeople.getState().error.MURAL).toBe("falhou");
    requestPeople("MURAL");
    expect(channel.sent).toHaveLength(1);
  });

  it("asks again for the lists already in memory after authentication", () => {
    usePeople.setState({
      lists: {
        "": [{ usuario: "ana", online: true }],
        MURAL: [{ usuario: "ana", online: true }],
      },
      loading: {},
      error: {},
    });
    channel.deliver({
      type: "auth",
      acesso: "x",
      expiraEm: 0,
      perfil: {},
    } as unknown as ServerMessage);
    expect(channel.sent).toHaveLength(2);
    expect(channel.sent).toEqual(
      expect.arrayContaining([
        { type: "pessoas:servidor" },
        { type: "sala:pessoas", code: "MURAL" },
      ]),
    );
  });

  it("also subscribes again when the seat is resumed", () => {
    usePeople.setState({ lists: { MURAL: [] }, loading: {}, error: {} });
    channel.deliver({ type: "retomado" } as unknown as ServerMessage);
    expect(channel.sent).toEqual([{ type: "sala:pessoas", code: "MURAL" }]);
  });

  it("room deleted disappears from memory", () => {
    channel.deliver({
      type: "sala:pessoas",
      code: "MURAL",
      pessoas: [{ usuario: "ana", online: true }],
    });
    channel.deliver({ type: "sala-apagada", code: "MURAL", message: "apagada" });
    expect(usePeople.getState().lists.MURAL).toBeUndefined();
    expect(usePeople.getState().error.MURAL).toBeUndefined();
  });

  it("without a call, asking does nothing", () => {
    disconnect();
    requestPeople("MURAL");
    expect(channel.sent).toHaveLength(0);
    expect(usePeople.getState().loading.MURAL).toBeUndefined();
  });

  it("end session forget all lists", () => {
    channel.deliver({
      type: "sala:pessoas",
      code: "MURAL",
      pessoas: [{ usuario: "ana", online: true }],
    });
    usePeople.getState().clear();
    expect(usePeople.getState().lists).toEqual({});
    expect(usePeople.getState().loading).toEqual({});
    expect(usePeople.getState().error).toEqual({});
  });
});
