// Visual apps through the real WebSocket: permission, session relay, snapshot,
// host migration and the sandbox headers on built-in app files.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
delete process.env.VERTICE_CHAT_S3_ENDPOINT;
delete process.env.VERTICE_ADMIN_PORT;
delete process.env.GOOGLE_CLIENT_ID;
delete process.env.VERTICE_CONVIDADOS;
delete process.env.VERTICE_DONO;
delete process.env.VERTICE_SENHA_MINIMA;
delete process.env.VERTICE_ACESSO_MIN;
delete process.env.VERTICE_REFRESH_DIAS;
delete process.env.VERTICE_CONVIDADO_HORAS;

const folder = mkdtempSync(join(tmpdir(), "vertice-apps-server-"));
const clientDir = join(folder, "client");
mkdirSync(join(clientDir, "apps", "quiz"), { recursive: true });
writeFileSync(
  join(clientDir, "apps", "quiz", "index.html"),
  "<!doctype html><title>Quiz test</title>",
);
process.env.VERTICE_CHAT_DADOS = join(folder, "data");
process.env.VERTICE_CLIENT_DIR = clientDir;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
const { startVerticeServer } = await import("./server.js");

let server;
const abertos = [];

before(async () => {
  server = await startVerticeServer({ port: 0, chat: { dataDir: join(folder, "data") } });
});

after(async () => {
  for (const ws of abertos) ws.terminate();
  await server.close();
  delete process.env.VERTICE_AUTH;
  delete process.env.VERTICE_JWT_SEGREDO;
  delete process.env.VERTICE_CLIENT_DIR;
  rmSync(folder, { recursive: true, force: true });
});

async function client() {
  const ws = new WebSocket(`ws://localhost:${server.port}`);
  const received = [];
  ws.on("message", (raw) => received.push(JSON.parse(String(raw))));
  abertos.push(ws);
  await new Promise((resolve) => ws.once("open", resolve));
  const speak = (message) => ws.send(JSON.stringify(message));
  const wait = async (predicate, timeout = 4000, from = 0) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const found = received.slice(from).find(predicate);
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("message did not arrive");
  };
  speak({ type: "client", protocol: 2, version: "2.17.1" });
  await wait((message) => message.type === "auth-config");
  return { ws, speak, wait, received };
}

async function register(name) {
  const clientWs = await client();
  clientWs.speak({
    type: "register",
    username: name,
    password: "senha-boa-123",
  });
  const auth = await clientWs.wait((message) => message.type === "auth");
  await clientWs.wait((message) => message.type === "authenticated");
  return { ...clientWs, auth };
}

async function joinPatio(c) {
  c.speak({ type: "join-room", code: "PATIO" });
  return c.wait(
    (message) => message.type === "room-joined" && message.room?.code === "PATIO",
  );
}

describe("visual apps over the real server", () => {
  it("checks the room permission, relays events, saves snapshots and migrates the host", async () => {
    const owner = await register("dono-apps");
    const member = await register("marina-apps");
    assert.equal(owner.auth.profile.owner, true);

    const ownerRoom = await joinPatio(owner);
    const memberRoom = await joinPatio(member);
    assert.equal(ownerRoom.room.canUseApps, true);
    assert.equal(memberRoom.room.canUseApps, true);

    // Deny apps for @all: the owner still gets through; the member does not.
    owner.speak({
      type: "room:permission",
      code: "PATIO",
      target: "@all",
      key: "usar_apps",
      value: "negar",
    });
    await member.wait(
      (message) =>
        message.type === "rooms" &&
        message.rooms.some(
          (room) => room.code === "PATIO" && room.canUseApps === false,
        ),
    );
    member.speak({ type: "app:start", appId: "quiz" });
    const denied = await member.wait((message) => message.type === "app:error");
    assert.equal(denied.code, "permission");

    // Give the permission back and let the member join.
    owner.speak({
      type: "room:permission",
      code: "PATIO",
      target: "@all",
      key: "usar_apps",
      value: null,
    });
    await member.wait(
      (message) =>
        message.type === "rooms" &&
        message.rooms.some(
          (room) => room.code === "PATIO" && room.canUseApps === true,
        ),
    );

    owner.speak({ type: "app:start", appId: "quiz" });
    const ownerJoined = await owner.wait(
      (message) => message.type === "app:joined",
    );
    const sessionId = ownerJoined.session.id;
    assert.equal(ownerJoined.session.appId, "quiz");
    assert.equal(ownerJoined.session.hostId, ownerJoined.you);

    const memberSession = await member.wait(
      (message) =>
        message.type === "app:session" &&
        message.session?.id === sessionId,
    );
    assert.equal(memberSession.session.appId, "quiz");

    member.speak({ type: "app:join", sessionId });
    const memberJoined = await member.wait(
      (message) => message.type === "app:joined",
    );
    assert.equal(memberJoined.you, memberJoined.session.participants.find((p) => p.name === "marina-apps")?.id);
    await owner.wait(
      (message) =>
        message.type === "app:session" &&
        message.session?.participants.length === 2,
    );

    member.speak({
      type: "app:message",
      sessionId,
      data: { kind: "answer", question: 0, option: 2 },
    });
    const relayed = await owner.wait(
      (message) =>
        message.type === "app:event" && message.data?.kind === "answer",
    );
    assert.equal(relayed.from, memberJoined.you);
    assert.deepEqual(relayed.data, { kind: "answer", question: 0, option: 2 });

    owner.speak({
      type: "app:snapshot",
      sessionId,
      data: { phase: "question", index: 0 },
    });
    const snapshot = await member.wait(
      (message) => message.type === "app:snapshot",
    );
    assert.deepEqual(snapshot.snapshot, { phase: "question", index: 0 });

    // The host leaves the room: the remaining participant becomes the host.
    owner.speak({ type: "leave-room" });
    const promoted = await member.wait(
      (message) =>
        message.type === "app:session" &&
        message.session?.hostId === memberJoined.you,
    );
    assert.equal(promoted.session.participants.length, 1);
    assert.equal(promoted.session.hostId, memberJoined.you);

    const beforeEnd = member.received.length;
    member.speak({ type: "app:end", sessionId });
    const ended = await member.wait(
      (message) => message.type === "app:session" && message.session === null,
      4000,
      beforeEnd,
    );
    assert.equal(ended.session, null);
  });

  it("serves built-in app files with the sandbox CSP header", async () => {
    const response = await fetch(
      `http://localhost:${server.port}/apps/quiz/index.html`,
    );
    assert.equal(response.status, 200);
    const csp = response.headers.get("content-security-policy") ?? "";
    assert.match(csp, /connect-src 'none'/);
    assert.match(csp, /script-src 'unsafe-inline'/);
    assert.match(csp, /frame-ancestors 'self'/);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.match(response.headers.get("permissions-policy") ?? "", /microphone=\(\)/);
    assert.match(await response.text(), /Quiz test/);
  });
});
