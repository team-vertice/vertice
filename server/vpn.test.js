import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  credenciaisDeRede,
  criarRedeDaSala,
  definirSegredoInterno,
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
  it("scopes the network id to the server key and the room code", () => {
    const room = roomWith();
    assert.match(room.rede.networkId, /^vertice-[0-9a-f]{10}-PATIO$/);
  });

  it("changes the network id when the server key changes", () => {
    definirSegredoInterno("chave-de-teste-um-0123456789");
    const um = roomWith();
    definirSegredoInterno("chave-de-teste-dois-0123456789");
    const dois = roomWith();
    assert.notEqual(um.rede.networkId, dois.rede.networkId);
    assert.match(um.rede.networkId, /-PATIO$/);
    assert.match(dois.rede.networkId, /-PATIO$/);
  });

  it("scopes the network id to a custom mesh subnet", () => {
    const antes = process.env.VERTICE_VPN_SUBNET;
    definirSegredoInterno("chave-subnet-0123456789");
    try {
      delete process.env.VERTICE_VPN_SUBNET;
      const padrao = roomWith();
      process.env.VERTICE_VPN_SUBNET = "10.99.0.0/16";
      const custom = roomWith();
      assert.notEqual(padrao.rede.networkId, custom.rede.networkId);
    } finally {
      if (antes === undefined) delete process.env.VERTICE_VPN_SUBNET;
      else process.env.VERTICE_VPN_SUBNET = antes;
    }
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

  it("carries the optional relay, UDP endpoint and mesh subnet", () => {
    const antes = {
      relay: process.env.VERTICE_VPN_RELAY,
      udp: process.env.VERTICE_VPN_UDP,
      subnet: process.env.VERTICE_VPN_SUBNET,
    };
    process.env.VERTICE_VPN_RELAY = "https://relay.exemplo";
    process.env.VERTICE_VPN_UDP = "relay.exemplo:443";
    process.env.VERTICE_VPN_SUBNET = "10.99.0.0/16";
    try {
      const credentials = credenciaisDeRede(roomWith());
      assert.equal(credentials.server, "https://relay.exemplo");
      assert.equal(credentials.serverUdp, "relay.exemplo:443");
      assert.equal(credentials.subnet, "10.99.0.0/16");

      // A bare UDP port uses the relay host; host bits are normalized away.
      process.env.VERTICE_VPN_UDP = "443";
      process.env.VERTICE_VPN_SUBNET = "10.99.5.7/16";
      const short = credenciaisDeRede(roomWith());
      assert.equal(short.serverUdp, "relay.exemplo:443");
      assert.equal(short.subnet, "10.99.0.0/16");
    } finally {
      for (const [key, value] of [
        ["VERTICE_VPN_RELAY", antes.relay],
        ["VERTICE_VPN_UDP", antes.udp],
        ["VERTICE_VPN_SUBNET", antes.subnet],
      ]) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it("omits the overrides when the server has no custom network", () => {
    const credentials = credenciaisDeRede(roomWith());
    assert.equal("server" in credentials, false);
    assert.equal("serverUdp" in credentials, false);
    assert.equal("subnet" in credentials, false);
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
      networkId: room.rede.networkId,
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
