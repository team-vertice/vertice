// Desktop (local) mode: the room LAN is a deployed-server feature. There are no
// persistent accounts to enforce the room limit, so the server must neither
// announce the option nor accept a room with the tunnel turned on.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
delete process.env.VERTICE_AUTH;
delete process.env.VERTICE_JWT_SEGREDO;
delete process.env.VERTICE_CHAT_S3_ENDPOINT;
delete process.env.VERTICE_ADMIN_PORT;
const folder = mkdtempSync(join(tmpdir(), "vertice-vpn-local-"));
process.env.VERTICE_CHAT_DADOS = folder;
const { startVerticeServer } = await import("./server.js");

let server;
const abertos = [];

before(async () => {
  server = await startVerticeServer({
    port: 0,
    auth: "local",
    chat: { dataDir: folder },
  });
});

after(async () => {
  for (const ws of abertos) ws.terminate();
  await server.close();
  rmSync(folder, { recursive: true, force: true });
});

async function client(name) {
  const ws = new WebSocket(`ws://localhost:${server.port}`);
  const received = [];
  ws.on("message", (raw) => received.push(JSON.parse(String(raw))));
  abertos.push(ws);
  await new Promise((resolve) => ws.once("open", resolve));
  const speak = (message) => ws.send(JSON.stringify(message));
  const expect = async (predicate, timeout = 5000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const found = [...received].reverse().find(predicate);
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(
      `expected message did not arrive; last: ${received
        .slice(-6)
        .map((message) => message.type)
        .join(",")}`,
    );
  };
  speak({ type: "client", protocol: 2, version: "2.10.0" });
  const config = await expect((message) => message.type === "auth-config");
  speak({ type: "guest", guestName: name });
  await expect((message) => message.type === "authenticated");
  return { speak, expect, received, config };
}

describe("room LAN in local mode", () => {
  it("does not announce the feature", async () => {
    const person = await client("sem-rede");
    assert.equal(person.config.mode, "local");
    assert.equal(person.config.vpn, false);
  });

  it("ignores a VPN request when creating a room", async () => {
    const owner = await client("cria-sem-rede");
    owner.speak({
      type: "create-room",
      name: "Sala local",
      vpn: { ativo: true, capacidade: 4 },
    });
    const created = await owner.expect(
      (message) => message.type === "room-created",
    );
    assert.equal(created.vpn.enabled, false);
    assert.equal(created.vpn.connected, 0);

    owner.speak({
      type: "room:network:set",
      code: created.code,
      ativo: true,
      capacidade: 4,
    });
    const error = await owner.expect(
      (message) =>
        message.type === "error" && /deploy/i.test(String(message.message)),
    );
    assert.match(String(error.message), /servidor/i);
  });
});
