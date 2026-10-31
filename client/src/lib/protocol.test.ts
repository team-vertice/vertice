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
    expect(toWire({ type: "chat:enviar", texto: "oi", idLocal: "1" } as any)).toMatchObject({ messageText: "oi" });
    expect(fromWire<any>({ type: "chat:message", room: "PATIO", message: { author: "César", messageText: "oi" } })).toMatchObject({
      type: "chat:mensagem",
      sala: "PATIO",
      mensagem: { autor: "César", texto: "oi" },
    });
  });
});
