import { beforeEach, describe, expect, it } from "vitest";
import { useCall } from "./call";

const person = (id: string) => ({
  id,
  name: id,
  account: false,
  muted: true,
  sharing: false,
  deafened: false,
});

describe("call store", () => {
  beforeEach(() => useCall.setState({ participants: [], room: null }));

  it("only changes the indicated participant", () => {
    useCall.getState().syncParticipants([person("a"), person("b")]);
    useCall.getState().updateParticipant("b", { muted: false });
    expect(useCall.getState().participants.map((p) => p.muted)).toEqual([true, false]);
  });

  it("remove who left without changing the rest", () => {
    useCall.getState().syncParticipants([person("a"), person("b")]);
    useCall.getState().removeParticipant("a");
    expect(useCall.getState().participants.map((p) => p.id)).toEqual(["b"]);
  });

  it("keeps the VPN count of the open room and of the sidebar in sync", () => {
    const vpn = { enabled: true, capacity: 8, connected: 0 };
    useCall.setState({
      room: { code: "PATIO", roomName: "Pátio", vpn } as never,
      rooms: [
        { code: "PATIO", roomName: "Pátio", vpn } as never,
        { code: "OUTRA", roomName: "Outra", vpn: { ...vpn } } as never,
      ],
    });

    useCall
      .getState()
      .updateRoomNetwork("PATIO", { ...vpn, connected: 3 });

    expect(useCall.getState().room?.vpn?.connected).toBe(3);
    expect(useCall.getState().rooms[0]?.vpn?.connected).toBe(3);
    // A broadcast about another room must not touch this one.
    expect(useCall.getState().rooms[1]?.vpn?.connected).toBe(0);
  });
});
