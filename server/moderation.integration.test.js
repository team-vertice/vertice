// Right-click moderation through the real server: server mute, server deafen, role
// hierarchy and the IP ban that erases what the person wrote.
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
const folder = mkdtempSync(join(tmpdir(), "vertice-moderacao-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
const { startVerticeServer } = await import("./server.js");

let server;
const sockets = [];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function client() {
  const ws = new WebSocket(`ws://localhost:${server.port}`);
  const received = [];
  let closeCode = null;
  ws.on("message", (raw) => received.push(JSON.parse(String(raw))));
  ws.on("close", (code) => {
    closeCode = code;
  });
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
  send({ type: "client", protocol: 2, version: "2.10.0" });
  await expect((message) => message.type === "auth-config");
  return { ws, send, expect, received, closed: () => closeCode };
}

async function register(name) {
  const person = await client();
  person.send({ type: "register", username: name, password: "senha-boa-123" });
  await person.expect((message) => message.type === "auth");
  const authenticated = await person.expect(
    (message) => message.type === "authenticated",
  );
  return { ...person, profile: authenticated.profile };
}

async function login(name) {
  const person = await client();
  person.send({ type: "login", username: name, password: "senha-boa-123" });
  await person.expect((message) => message.type === "auth");
  const authenticated = await person.expect(
    (message) => message.type === "authenticated",
  );
  return { ...person, profile: authenticated.profile };
}

async function guest(name) {
  const person = await client();
  person.send({ type: "guest", guestName: name });
  await person.expect((message) => message.type === "authenticated");
  return person;
}

const enter = async (person, code) => {
  person.send({ type: "join-room", code });
  return person.expect(
    (message) => message.type === "room-joined" && message.room.code === code,
  );
};

before(async () => {
  server = await startVerticeServer({ port: 0, chat: { dataDir: folder } });
});

after(async () => {
  for (const ws of sockets) ws.terminate();
  await server?.close();
  delete process.env.VERTICE_AUTH;
  delete process.env.VERTICE_JWT_SEGREDO;
  rmSync(folder, { recursive: true, force: true });
});

describe("participant moderation", () => {
  it("mutes and deafens on the server, and denies a member without permission", async () => {
    const owner = await register("dono-moderacao");
    const marina = await register("marina-moderacao");
    const alvo = await guest("alvo-moderacao");

    owner.send({ type: "create-room", code: "MODERA" });
    await owner.expect((message) => message.type === "room-created");
    await enter(owner, "MODERA");
    await enter(marina, "MODERA");
    await enter(alvo, "MODERA");
    const alvoId = alvo.received.find((message) => message.type === "session")?.id;
    assert.ok(alvoId);

    // A plain member cannot use the menu.
    marina.send({
      type: "moderation:user",
      action: "mute",
      target: { id: alvoId },
      value: true,
    });
    const denied = await marina.expect(
      (message) => message.type === "moderation:result",
    );
    assert.equal(denied.ok, false);
    assert.match(denied.error, /permiss/i);

    owner.send({
      type: "moderation:user",
      action: "mute",
      target: { id: alvoId },
      value: true,
    });
    await owner.expect(
      (message) => message.type === "moderation:result" && message.ok,
    );
    const muted = await alvo.expect(
      (message) => message.type === "moderation:state" && message.muted === true,
    );
    assert.equal(muted.deafened, false);
    await owner.expect(
      (message) =>
        message.type === "peer-updated" &&
        message.peer.id === alvoId &&
        message.peer.muted === true &&
        message.peer.serverMuted === true,
    );

    // The target cannot bypass the server mute by announcing an open microphone.
    alvo.send({
      type: "presence",
      muted: false,
      screenSharing: false,
      deafened: false,
      camera: false,
    });
    await owner.expect(
      (message) =>
        message.type === "peer-updated" &&
        message.peer.id === alvoId &&
        message.peer.muted === true,
    );

    owner.send({
      type: "moderation:user",
      action: "mute",
      target: { id: alvoId },
      value: false,
    });
    await alvo.expect(
      (message) => message.type === "moderation:state" && message.muted === false,
    );

    owner.send({
      type: "moderation:user",
      action: "deafen",
      target: { id: alvoId },
      value: true,
    });
    await alvo.expect(
      (message) => message.type === "moderation:state" && message.deafened === true,
    );
    await owner.expect(
      (message) =>
        message.type === "peer-updated" &&
        message.peer.id === alvoId &&
        message.peer.deafened === true &&
        message.peer.serverDeafened === true,
    );

    // The Owner is above everyone: no one can moderate them.
    alvo.send({
      type: "moderation:user",
      action: "ban",
      target: { id: owner.received.find((message) => message.type === "session")?.id },
      value: true,
    });
    const hierarchy = await alvo.expect(
      (message) => message.type === "moderation:result" && message.ok === false,
    );
    assert.match(hierarchy.error, /permiss/i);
  });

  it("bans by tag, closes the account and erases the messages it wrote", async () => {
    const owner = await login("dono-moderacao");
    const alvo = await register("tag-alvo");
    await enter(owner, "MODERA");
    await enter(alvo, "MODERA");
    const alvoId = alvo.received.find((message) => message.type === "session")?.id;

    alvo.send({ type: "chat:send", messageText: "apague pela tag", idLocal: "tag-1" });
    const message = await owner.expect(
      (m) => m.type === "chat:message" && m.message?.messageText === "apague pela tag",
    );

    owner.send({
      type: "moderation:user",
      action: "ban",
      targetType: "tag",
      target: { id: alvoId },
      reason: "teste por tag",
    });
    const result = await owner.expect(
      (message) => message.type === "moderation:result" && message.action === "ban",
    );
    assert.equal(result.ok, true);
    assert.equal(result.targetType, "tag");
    await owner.expect(
      (m) => m.type === "chat:removed" && m.ids.includes(message.message.id),
    );
    await alvo.expect((m) => m.type === "banido");
    await wait(250);
    assert.equal(alvo.closed(), 4003);

    // The tag cannot log in again, even from the same IP that owns other sessions.
    const tentativa = await client();
    tentativa.send({ type: "login", username: "tag-alvo", password: "senha-boa-123" });
    const refused = await tentativa.expect(
      (m) =>
        (m.type === "auth-error" && /banida/i.test(m.message)) ||
        m.type === "banido",
    );
    assert.ok(refused);
  });

  it("bans a tag even when the account is offline", async () => {
    const owner = await login("dono-moderacao");
    const alvo = await register("tag-offline");
    await enter(owner, "MODERA");
    await enter(alvo, "MODERA");
    alvo.send({ type: "chat:send", messageText: "mensagem offline", idLocal: "off-1" });
    const message = await owner.expect(
      (m) => m.type === "chat:message" && m.message?.messageText === "mensagem offline",
    );

    alvo.ws.terminate();
    await wait(300);

    owner.send({
      type: "moderation:user",
      action: "ban",
      targetType: "tag",
      target: { accountId: alvo.profile.id, tag: "tag-offline" },
      reason: "offline",
    });
    const result = await owner.expect(
      (m) => m.type === "moderation:result" && m.action === "ban" && m.targetType === "tag",
    );
    assert.equal(result.ok, true);
    await owner.expect(
      (m) => m.type === "chat:removed" && m.ids.includes(message.message.id),
    );

    const tentativa = await client();
    tentativa.send({ type: "login", username: "tag-offline", password: "senha-boa-123" });
    await tentativa.expect(
      (m) =>
        (m.type === "auth-error" && /banida/i.test(m.message)) ||
        m.type === "banido",
    );
  });

  it("bans the IP, closes the session and erases the messages the person wrote", async () => {
    const owner = await login("dono-moderacao");
    const alvo = await guest("alvo-ban");
    await enter(owner, "MODERA");
    await enter(alvo, "MODERA");
    const alvoId = alvo.received.find((message) => message.type === "session")?.id;

    alvo.send({ type: "chat:send", messageText: "apague isto", idLocal: "ban-1" });
    const message = await owner.expect(
      (m) => m.type === "chat:message" && m.message?.messageText === "apague isto",
    );

    owner.send({
      type: "moderation:user",
      action: "ban",
      target: { id: alvoId },
      reason: "teste",
    });
    const result = await owner.expect(
      (message) => message.type === "moderation:result" && message.action === "ban",
    );
    assert.equal(result.ok, true);
    assert.ok(result.removed >= 1);

    await owner.expect(
      (m) => m.type === "chat:removed" && m.ids.includes(message.message.id),
    );
    await alvo.expect((m) => m.type === "banido");
    await wait(300);
    assert.equal(alvo.closed(), 4003);

    // The IP is in the ban list: the main HTTP now refuses the connection.
    const blocked = await fetch(`http://localhost:${server.port}/`);
    assert.equal(blocked.status, 403);
  });
});
