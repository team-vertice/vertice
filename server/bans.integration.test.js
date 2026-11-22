// IP bans and timeouts through the real server: HTTP, WebSocket, restart and release.
// The panel runs on a free port; the admin database is the same temporary folder used by
// the rest of the server, so the test also proves the list survives a restart.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
delete process.env.VERTICE_CHAT_S3_ENDPOINT;
delete process.env.VERTICE_CONVIDADOS;
delete process.env.VERTICE_DONO;
const folder = mkdtempSync(join(tmpdir(), "vertice-banidos-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
process.env.VERTICE_ADMIN_PORT = "0";
process.env.VERTICE_ADMIN_SENHA = "senha-do-painel-123";
const { startVerticeServer } = await import("./server.js");

let server;
const adminUser = "admin";
const adminPassword = process.env.VERTICE_ADMIN_SENHA;
const authorization = `Basic ${Buffer.from(`${adminUser}:${adminPassword}`).toString("base64")}`;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const admin = (path, options = {}) =>
  fetch(`http://127.0.0.1:${server.painel.port}${path}`, {
    ...options,
    headers: {
      Authorization: authorization,
      "X-Vertice-Admin": "1",
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });

const openSocket = async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}`);
  const messages = [];
  let closed = null;
  ws.on("message", (raw) => messages.push(JSON.parse(String(raw))));
  ws.on("close", (code) => {
    closed = code;
  });
  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  return { ws, messages, closed: () => closed };
};

before(async () => {
  server = await startVerticeServer({ port: 0, chat: { dataDir: folder } });
});

after(async () => {
  for (const ws of sockets) ws.terminate();
  await server?.close();
  delete process.env.VERTICE_ADMIN_PORT;
  delete process.env.VERTICE_ADMIN_SENHA;
  delete process.env.VERTICE_AUTH;
  delete process.env.VERTICE_JWT_SEGREDO;
  rmSync(folder, { recursive: true, force: true });
});

const sockets = [];
const connect = async () => {
  const client = await openSocket();
  sockets.push(client.ws);
  return client;
};

describe("IP and tag bans", () => {
  it("adds and releases a tag from the panel", async () => {
    const created = await admin("/api/banidos", {
      method: "POST",
      body: JSON.stringify({
        alvoTipo: "tag",
        tag: "@TagDeTeste",
        motivo: "teste de tag",
        tipo: "ban",
      }),
    });
    assert.equal(created.status, 201, await created.text());
    const list = await (await admin("/api/banidos")).json();
    assert.ok(
      list.banidos.some(
        (entry) => entry.alvoTipo === "tag" && entry.tag === "tagdeteste",
      ),
    );
    const released = await admin("/api/banidos/tag/tagdeteste", {
      method: "DELETE",
    });
    assert.equal(released.status, 204);
  });

  it("blocks HTTP and WebSocket, survives a restart and is released from the panel", async () => {
    // Before the ban everything works.
    assert.equal((await fetch(`http://127.0.0.1:${server.port}/`)).status, 200);
    const before = await connect();
    await wait(150);
    assert.ok(before.messages.some((m) => m.type === "vertice"));
    before.ws.terminate();

    const banned = await admin("/api/banidos", {
      method: "POST",
      body: JSON.stringify({ ip: "127.0.0.1", motivo: "teste", tipo: "ban" }),
    });
    assert.equal(banned.status, 201, await banned.text());

    assert.equal((await fetch(`http://127.0.0.1:${server.port}/`)).status, 403);
    const blocked = await connect();
    await wait(300);
    assert.equal(blocked.closed(), 4003);
    assert.ok(blocked.messages.some((m) => m.type === "banido"));

    const list = await (await admin("/api/banidos")).json();
    assert.ok(list.banidos.some((b) => b.ip === "127.0.0.1" && b.tipo === "ban"));

    // A timeout replaces the ban and carries a future expiry.
    const timeout = await admin("/api/banidos", {
      method: "POST",
      body: JSON.stringify({
        ip: "127.0.0.1",
        motivo: "flood",
        tipo: "timeout",
        minutos: 5,
      }),
    });
    assert.equal(timeout.status, 201, await timeout.text());
    const timed = (await (await admin("/api/banidos")).json()).banidos.find(
      (b) => b.ip === "127.0.0.1",
    );
    assert.equal(timed.tipo, "timeout");
    assert.ok(timed.expiraEm > Date.now());

    // Restart with the same folder: the ban is still in the database.
    await server.close();
    await wait(400);
    server = await startVerticeServer({ port: 0, chat: { dataDir: folder } });
    assert.equal((await fetch(`http://127.0.0.1:${server.port}/`)).status, 403);

    // Release: HTTP and WebSocket are back.
    const released = await admin("/api/banidos/127.0.0.1", { method: "DELETE" });
    assert.equal(released.status, 204);
    assert.equal((await fetch(`http://127.0.0.1:${server.port}/`)).status, 200);
    const after = await connect();
    await wait(150);
    assert.ok(after.messages.some((m) => m.type === "vertice"));
    after.ws.terminate();
  });
});
