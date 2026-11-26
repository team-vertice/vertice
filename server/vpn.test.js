import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  networkCredentials,
  createRoomNetwork,
  setInternalSecret,
  normalizeCapacity,
  networkForDatabase,
  publicNetwork,
  hasVpnSpace,
} from "./vpn/index.js";

function roomWith(members = [], extra = {}) {
  const room = {
    code: "PATIO",
    senha: null,
    members: new Map(),
    ...extra,
  };
  for (const member of members) room.members.set(member.id, member);
  room.network = createRoomNetwork(room, { enabled: true, capacity: 2 });
  return room;
}

describe("room virtual LAN", () => {
  it("scopes the network id to the server key and the room code", () => {
    const room = roomWith();
    assert.match(room.network.networkId, /^vertice-[0-9a-f]{10}-PATIO$/);
  });

  it("changes the network id when the server key changes", () => {
    setInternalSecret("test-key-one-0123456789");
    const first = roomWith();
    setInternalSecret("test-key-two-0123456789");
    const second = roomWith();
    assert.notEqual(first.network.networkId, second.network.networkId);
    assert.match(first.network.networkId, /-PATIO$/);
    assert.match(second.network.networkId, /-PATIO$/);
  });

  it("scopes the network id to a custom mesh subnet", () => {
    const before = process.env.VERTICE_VPN_SUBNET;
    setInternalSecret("test-subnet-key-0123456789");
    try {
      delete process.env.VERTICE_VPN_SUBNET;
      const defaultNetwork = roomWith();
      process.env.VERTICE_VPN_SUBNET = "10.99.0.0/16";
      const custom = roomWith();
      assert.notEqual(defaultNetwork.network.networkId, custom.network.networkId);
    } finally {
      if (before === undefined) delete process.env.VERTICE_VPN_SUBNET;
      else process.env.VERTICE_VPN_SUBNET = before;
    }
  });

  it("clamps capacity to 2..8", () => {
    assert.equal(normalizeCapacity(1), 2);
    assert.equal(normalizeCapacity(3), 3);
    assert.equal(normalizeCapacity(99), 8);
    assert.equal(normalizeCapacity("4"), 4);
  });

  it("limits only the VPN, never the room itself", () => {
    const room = roomWith([
      { id: "a", socket: { id: "a" }, onVpn: true },
      { id: "b", socket: { id: "b" } },
    ]);
    // `b` is in the room but not on the tunnel: one slot remains.
    assert.equal(hasVpnSpace(room, room.members.get("b")), true);
    room.members.get("b").onVpn = true;
    const third = { id: "c", socket: { id: "c" } };
    room.members.set("c", third);
    assert.equal(hasVpnSpace(room, third), false);
    // Already connected stays allowed (idempotent).
    assert.equal(hasVpnSpace(room, room.members.get("a")), true);
    // Bots never take a tunnel slot.
    assert.equal(hasVpnSpace(room, { socket: { bot: true } }), false);
    room.network.enabled = false;
    assert.equal(hasVpnSpace(room, third), false);
  });

  it("derives private rooms from the room password and public rooms from the internal key", () => {
    const publicRoom = roomWith();
    const publicCredentials = networkCredentials(publicRoom);
    assert.equal(publicCredentials.secretMode, "internal");
    assert.ok(publicCredentials.secret);

    const privateRoom = roomWith([], { senha: { sal: Buffer.alloc(1), chave: Buffer.alloc(1) } });
    const privateCredentials = networkCredentials(privateRoom);
    assert.equal(privateCredentials.secretMode, "room-password");
    assert.equal(privateCredentials.secret, undefined);
  });

  it("carries the optional relay, UDP endpoint and mesh subnet", () => {
    const before = {
      relay: process.env.VERTICE_VPN_RELAY,
      udp: process.env.VERTICE_VPN_UDP,
      subnet: process.env.VERTICE_VPN_SUBNET,
    };
    process.env.VERTICE_VPN_RELAY = "https://relay.exemplo";
    process.env.VERTICE_VPN_UDP = "relay.exemplo:443";
    process.env.VERTICE_VPN_SUBNET = "10.99.0.0/16";
    try {
      const credentials = networkCredentials(roomWith());
      assert.equal(credentials.server, "https://relay.exemplo");
      assert.equal(credentials.serverUdp, "relay.exemplo:443");
      assert.equal(credentials.subnet, "10.99.0.0/16");

      // A bare UDP port uses the relay host; host bits are normalized away.
      process.env.VERTICE_VPN_UDP = "443";
      process.env.VERTICE_VPN_SUBNET = "10.99.5.7/16";
      const short = networkCredentials(roomWith());
      assert.equal(short.serverUdp, "relay.exemplo:443");
      assert.equal(short.subnet, "10.99.0.0/16");
    } finally {
      for (const [key, value] of [
        ["VERTICE_VPN_RELAY", before.relay],
        ["VERTICE_VPN_UDP", before.udp],
        ["VERTICE_VPN_SUBNET", before.subnet],
      ]) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it("omits the overrides when the server has no custom network", () => {
    const credentials = networkCredentials(roomWith());
    assert.equal("server" in credentials, false);
    assert.equal("serverUdp" in credentials, false);
    assert.equal("subnet" in credentials, false);
  });

  it("publishes no secret and counts connected peers", () => {
    const room = roomWith([
      { id: "a", socket: { id: "a" }, onVpn: true },
      { id: "b", socket: { id: "b" } },
    ]);
    assert.deepEqual(publicNetwork(room), {
      ativo: true,
      capacidade: 2,
      provider: "nuvia",
      networkId: room.network.networkId,
      conectados: 1,
    });
    const row = networkForDatabase(room);
    assert.equal(row.roomCode, "PATIO");
    assert.equal(row.enabled, true);
    assert.equal(row.capacity, 2);
    assert.equal("secret" in row, false);
  });

  it("does not hand out credentials when the network is off", () => {
    const room = roomWith();
    room.network.enabled = false;
    assert.equal(networkCredentials(room), null);
  });
});
