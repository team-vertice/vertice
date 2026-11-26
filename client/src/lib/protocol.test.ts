import { describe, expect, it } from "vitest";
import { fromWire, toWire } from "./protocol";

describe("English wire protocol", () => {
  it("keeps room icon and description when translating back", () => {
    const wire = {
      type: "rooms",
      rooms: [
        {
          code: "PATIO",
          roomName: "Pátio",
          description: "conversa leve",
          icon: "⌁",
          kind: "voice",
          protected: false,
          count: 2,
          participants: [{ id: "p1", userName: "César", account: false, muted: true, screenSharing: false, deafened: false }],
        },
      ],
    };
    const internal = fromWire<any>(wire);
    expect(internal.rooms[0]).toMatchObject({
      code: "PATIO",
      roomName: "Pátio",
      description: "conversa leve",
      icon: "⌁",
      kind: "voice",
      protected: false,
    });
    expect(internal.rooms[0].participants[0].userName).toBe("César");
  });

  it("keeps the icon and description on the way out", () => {
    const internal = {
      type: "rooms",
      rooms: [{ code: "PATIO", roomName: "Pátio", description: "conversa leve", icon: "⌁", kind: "voice", protected: false, count: 2 }],
    };
    const wire = toWire(internal as any) as { rooms: Record<string, unknown>[] };
    expect(wire.rooms[0]).toMatchObject({
      code: "PATIO",
      roomName: "Pátio",
      description: "conversa leve",
      icon: "⌁",
      kind: "voice",
      protected: false,
    });
  });

  it("translates the group layout and the exception table", () => {
    const wire = {
      type: "room:groups",
      canEdit: true,
      layout: {
        groups: [
          {
            id: "g1",
            groupName: "Salas",
            rooms: ["PATIO"],
            permissions: { "@all": { access: "allow" } },
          },
        ],
        loose: ["MURAL"],
      },
    };
    const internal = fromWire<any>(wire);
    expect(internal.layout).toEqual({
      grupos: [
        {
          id: "g1",
          nome: "Salas",
          salas: ["PATIO"],
          permissoes: { "@all": { acessar: "permitir" } },
        },
      ],
      soltas: ["MURAL"],
    });
    expect(toWire(internal as any)).toMatchObject(wire);
  });

  it("translates a single permission target, key and value", () => {
    expect(
      toWire({
        type: "room:permission",
        code: "PATIO",
        target: "cargo:dj",
        key: "conversar",
        value: "negar",
      } as any),
    ).toMatchObject({
      target: "role:dj",
      key: "chat",
      value: "deny",
    });
  });

  it("uses guestName and messageText", () => {
    expect(toWire({ type: "guest", name: "César" } as any)).toMatchObject({ guestName: "César" });
    expect(toWire({ type: "chat:send", messageText: "oi", idLocal: "1" } as any)).toMatchObject({ messageText: "oi" });
    expect(fromWire<any>({ type: "chat:message", room: "PATIO", message: { author: "César", messageText: "oi" } })).toMatchObject({
      type: "chat:message",
      room: "PATIO",
      message: { author: "César", messageText: "oi" },
    });
  });
});

describe("account profile", () => {
  it("passes the English profile through", () => {
    const message = {
      type: "account:profile" as const,
      profile: { id: "a1", userName: "dono", displayName: "César Dono" },
    };
    expect(fromWire<any>(message)).toMatchObject(message);
  });

  it("passes the English display update through", () => {
    const message = { type: "account:display" as const, displayName: "César Dono" };
    expect(toWire(message as any)).toMatchObject(message);
  });
});

describe("member list", () => {
  it("passes the English member contract through", () => {
    const message = {
      type: "member:listed" as const,
      members: [
        {
          accountId: "a1",
          userName: "mock01",
          displayName: "Alice Bennett",
          roles: [{ id: "membro", name: "Membro", color: "#c7f277" }],
        },
      ],
    };
    expect(fromWire<any>(message)).toMatchObject(message);
  });
});

describe("ICE configuration", () => {
  it("keeps TURN username and credential untouched", () => {
    const wire = {
      type: "ice-config",
      servers: [
        {
          urls: ["turn:turn.example.org:3478"],
          username: "user",
          credential: "secret",
        },
      ],
    };
    const internal = fromWire<any>(wire);
    expect(internal.servers[0]).toMatchObject({
      urls: ["turn:turn.example.org:3478"],
      username: "user",
      credential: "secret",
    });
    expect(internal.servers[0].credencial).toBeUndefined();
  });
});

describe("WebRTC signal", () => {
  it("keeps `from` and `to` in both directions", () => {
    const incoming = fromWire<any>({ type: "signal", from: "peer-1", signal: { type: "offer", description: { type: "offer", sdp: "v=0" } } });
    expect(incoming).toMatchObject({
      type: "signal",
      from: "peer-1",
      signal: { type: "offer", description: { type: "offer", sdp: "v=0" } },
    });
    const outgoing = toWire({ type: "signal", to: "peer-1", signal: { type: "answer", description: { type: "answer", sdp: "v=0" } } } as any);
    expect(outgoing).toMatchObject({
      type: "signal",
      to: "peer-1",
      signal: { type: "answer", description: { type: "answer", sdp: "v=0" } },
    });
  });
});
