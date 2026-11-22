import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  credenciaisDeRede,
  criarRedeDaSala,
  normalizarCapacidade,
  redeParaBanco,
  redePublica,
  temEspacoNaVpn,
} from "./vpn/index.js";

function roomWith(members = [], extra = {}) {
  const room = {
    code: "PATIO",
    senha: null,
    members: new Map(),
    ...extra,
  };
  for (const member of members) room.members.set(member.id, member);
  room.rede = criarRedeDaSala(room, { ativo: true, capacidade: 2 });
  return room;
}

describe("room virtual LAN", () => {
  it("uses the unique room code as the network id", () => {
    const room = roomWith();
    assert.equal(room.rede.networkId, "vertice-PATIO");
  });

  it("clamps capacity to 2..8", () => {
    assert.equal(normalizarCapacidade(1), 2);
    assert.equal(normalizarCapacidade(3), 3);
    assert.equal(normalizarCapacidade(99), 8);
    assert.equal(normalizarCapacidade("4"), 4);
  });

  it("limits only the VPN, never the room itself", () => {
    const room = roomWith([
      { id: "a", socket: { id: "a" }, vpnConectado: true },
      { id: "b", socket: { id: "b" } },
    ]);
    // `b` is in the room but not on the tunnel: one slot remains.
    assert.equal(temEspacoNaVpn(room, room.members.get("b")), true);
    room.members.get("b").vpnConectado = true;
    const terceiro = { id: "c", socket: { id: "c" } };
    room.members.set("c", terceiro);
    assert.equal(temEspacoNaVpn(room, terceiro), false);
    // Already connected stays allowed (idempotent).
    assert.equal(temEspacoNaVpn(room, room.members.get("a")), true);
    // Bots never take a tunnel slot.
    assert.equal(temEspacoNaVpn(room, { socket: { bot: true } }), false);
    room.rede.ativo = false;
    assert.equal(temEspacoNaVpn(room, terceiro), false);
  });

  it("derives private rooms from the room password and public rooms from the internal key", () => {
    const publicRoom = roomWith();
    const publicCredentials = credenciaisDeRede(publicRoom);
    assert.equal(publicCredentials.secretMode, "internal");
    assert.ok(publicCredentials.secret);

    const privateRoom = roomWith([], { senha: { sal: Buffer.alloc(1), chave: Buffer.alloc(1) } });
    const privateCredentials = credenciaisDeRede(privateRoom);
    assert.equal(privateCredentials.secretMode, "room-password");
    assert.equal(privateCredentials.secret, undefined);
  });

  it("publishes no secret and counts connected peers", () => {
    const room = roomWith([
      { id: "a", socket: { id: "a" }, vpnConectado: true },
      { id: "b", socket: { id: "b" } },
    ]);
    assert.deepEqual(redePublica(room), {
      ativo: true,
      capacidade: 2,
      provider: "nuvia",
      conectados: 1,
    });
    const row = redeParaBanco(room);
    assert.equal(row.roomCode, "PATIO");
    assert.equal(row.enabled, true);
    assert.equal(row.capacity, 2);
    assert.equal("secret" in row, false);
  });

  it("does not hand out credentials when the network is off", () => {
    const room = roomWith();
    room.rede.ativo = false;
    assert.equal(credenciaisDeRede(room), null);
  });
});
