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
      name: "Pátio",
      description: "conversa leve",
      icon: "⌁",
      tipo: "voz",
      protegida: false,
    });
    expect(internal.rooms[0].participantes[0].name).toBe("César");
  });

  it("keeps the icon and description on the way out", () => {
    const internal = {
      type: "rooms",
      rooms: [{ code: "PATIO", name: "Pátio", description: "conversa leve", icon: "⌁", tipo: "voz", protegida: false, count: 2 }],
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
  it("keeps the display name when translating the wire message", () => {
    const internal = fromWire<any>({
      type: "account:profile",
      profile: {
        id: "a1",
        userName: "dono",
        displayName: "César Dono",
      },
    });
    expect(internal).toMatchObject({
      type: "conta:perfil",
      perfil: { usuario: "dono", exibicao: "César Dono" },
    });
  });

  it("translates the display name on the way out", () => {
    const wire = toWire({
      type: "conta:exibicao",
      exibicao: "César Dono",
    } as any) as any;
    expect(wire).toMatchObject({
      type: "account:display",
      displayName: "César Dono",
    });
  });
});

describe("member list", () => {  it("translates the roles nested in each member", () => {
    const internal = fromWire<any>({
      type: "member:listed",
      members: [
        {
          accountId: "a1",
          userName: "mock01",
          displayName: "Alice Bennett",
          roles: [{ id: "membro", roleName: "Membro", color: "#c7f277" }],
        },
      ],
    });
    expect(internal.membros[0].cargos[0]).toMatchObject({
      id: "membro",
      nome: "Membro",
      cor: "#c7f277",
    });
    expect(internal.membros[0].cargos[0].roleName).toBeUndefined();

    const wire = toWire({
      type: "membro:lista",
      membros: [
        {
          contaId: "a1",
          usuario: "mock01",
          exibicao: "Alice Bennett",
          cargos: [{ id: "membro", nome: "Membro", cor: "#c7f277" }],
        },
      ],
    } as any) as any;
    expect(wire.members[0].roles[0]).toMatchObject({
      id: "membro",
      roleName: "Membro",
      color: "#c7f277",
    });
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
