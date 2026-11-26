// Room VPN capacity and credentials over the real wire protocol. The desktop
// agent is not involved: the room itself has no limit, only the tunnel has a
// capacity, and credentials are handed out only after an explicit join.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
delete process.env.VERTICE_CHAT_S3_ENDPOINT;
delete process.env.VERTICE_ADMIN_PORT;
delete process.env.VERTICE_CONVIDADOS;
delete process.env.VERTICE_DONO;
process.env.VERTICE_CHAT_DADOS = mkdtempSync(join(tmpdir(), "vertice-vpn-"));
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
const folder = process.env.VERTICE_CHAT_DADOS;
const { startVerticeServer } = await import("./server.js");

let server;
const sockets = [];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function client() {
  const ws = new WebSocket(`ws://localhost:${server.port}?wire=en`);
  const received = [];
  ws.on("message", (raw) => received.push(JSON.parse(String(raw))));
  sockets.push(ws);
  await new Promise((resolve) => ws.once("open", resolve));
  const send = (message) => ws.send(JSON.stringify(message));
  const expect = async (predicate, timeout = 5000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const found = [...received].reverse().find(predicate);
      if (found) return found;
      await wait(20);
    }
    throw new Error(
      `expected message did not arrive; last: ${received
        .slice(-8)
        .map((message) => message.type)
        .join(",")}`,
    );
  };
  send({ type: "cliente", protocolo: 1, versao: "teste", wire: "en" });
  const config = await expect((message) => message.type === "auth-config");
  return { ws, send, expect, received, config };
}

async function register(name) {
  const person = await client();
  person.send({ type: "register", username: name, password: "senha-boa-123" });
  await person.expect((message) => message.type === "auth");
  await person.expect((message) => message.type === "authenticated");
  return person;
}

before(async () => {
  server = await startVerticeServer({ port: 0, chat: { dataDir: folder } });
});

after(async () => {
  for (const ws of sockets) ws.terminate();
  await server.close();
  rmSync(folder, { recursive: true, force: true });
});

describe("room VPN over the wire", () => {
  it("announces the feature on a deployed server", async () => {
    const person = await client();
    assert.equal(person.config.vpn, true);
  });

  it("keeps the room open and limits only the tunnel", async () => {
    const owner = await register("vpn-owner");
    const second = await register("vpn-second");
    const third = await register("vpn-third");

    owner.send({
      type: "create-room",
      name: "Sala VPN",
      kind: "voice",
      vpn: { enabled: true, capacity: 2 },
    });
    const created = await owner.expect((message) => message.type === "room-created");
    assert.equal(created.vpn.enabled, true);
    assert.equal(created.vpn.capacity, 2);
    const code = created.code;

    const joined = await owner.expect(
      (message) => message.type === "room-joined" && message.room.code === code,
    );
    assert.equal(joined.room.vpn.enabled, true);
    // Joining the room no longer connects the tunnel automatically.
    await wait(150);
    assert.equal(
      owner.received.some((message) => message.type === "room:network:credentials"),
      false,
    );

    owner.send({ type: "room:network:join", code });
    const ownerCredentials = await owner.expect(
      (message) => message.type === "room:network:credentials",
    );
    assert.match(ownerCredentials.networkId, new RegExp(`^vertice-[0-9a-f]{10}-${code}$`));
    assert.equal(ownerCredentials.secretMode, "internal");
    assert.equal(ownerCredentials.capacity, 2);
    assert.ok(ownerCredentials.secret);

    // The room has no capacity: the second person enters before joining the VPN.
    second.send({ type: "join-room", code });
    await second.expect(
      (message) => message.type === "room-joined" && message.room.code === code,
    );
    await wait(100);
    assert.equal(
      second.received.some((message) => message.type === "room:network:credentials"),
      false,
    );
    second.send({ type: "room:network:join", code });
    const secondCredentials = await second.expect(
      (message) => message.type === "room:network:credentials",
    );
    assert.equal(secondCredentials.secret, ownerCredentials.secret);

    // The two report their tunnels: now the VPN is really at capacity.
    owner.send({
      type: "room:network:status",
      code,
      conectado: true,
      ip: "10.240.1.2",
    });
    await owner.expect(
      (message) =>
        message.type === "room:network:state" && message.connected === 1,
    );
    second.send({
      type: "room:network:status",
      code,
      conectado: true,
      ip: "10.240.1.3",
    });
    await owner.expect(
      (message) =>
        message.type === "room:network:state" && message.connected === 2,
    );

    // Third person: room yes, tunnel full.
    third.send({ type: "join-room", code });
    await third.expect(
      (message) => message.type === "room-joined" && message.room.code === code,
    );
    third.send({ type: "room:network:join", code });
    const full = await third.expect(
      (message) => message.type === "room:error" && /cheia|limite/i.test(message.message),
    );
    assert.equal(full.network, true);

    const list = await owner.expect(
      (message) =>
        message.type === "rooms" &&
        message.rooms.some(
          (room) => room.code === code && room.participants?.some((p) => p.vpn),
        ),
    );
    const room = list.rooms.find((item) => item.code === code);
    const onVpn = room.participants.filter((person) => person.vpn);
    assert.equal(onVpn.length, 2);
    assert.deepEqual(
      onVpn.map((person) => person.vpnIp).sort(),
      ["10.240.1.2", "10.240.1.3"],
    );

    // Turning it off drops everyone from the tunnel, not from the room.
    owner.send({
      type: "room:network:set",
      code,
      enabled: false,
      capacity: 2,
    });
    const off = await owner.expect(
      (message) => message.type === "room:network:state" && message.enabled === false,
    );
    assert.equal(off.code, code);
    const cleared = await owner.expect(
      (message) =>
        message.type === "rooms" &&
        message.rooms.some(
          (item) =>
            item.code === code &&
            (item.participants ?? []).every((person) => !person.vpn),
        ),
    );
    assert.ok(cleared);
    third.send({ type: "join-room", code });
    await third.expect(
      (message) => message.type === "room-joined" && message.room.code === code,
    );
  });
});
