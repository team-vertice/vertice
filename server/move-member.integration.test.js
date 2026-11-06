// Moving someone between voice rooms: Owner, a role with `mover_membros`, and the denial
// for everyone else. Runs the real server and the real wire messages.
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
const folder = mkdtempSync(join(tmpdir(), "vertice-mover-"));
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
  send({ type: "cliente", protocolo: 1, versao: "teste" });
  await expect((message) => message.type === "auth-config");
  return { ws, send, expect, received };
}

async function register(name) {
  const person = await client();
  person.send({ type: "register", username: name, password: "senha-boa-123" });
  await person.expect((message) => message.type === "auth");
  const authenticated = await person.expect(
    (message) => message.type === "authenticated",
  );
  return { ...person, profile: authenticated.perfil };
}

async function guest(name) {
  const person = await client();
  person.send({ type: "guest", name });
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

describe("move member", () => {
  it("Owner moves, role holder moves, self-move is free, and moving others without permission is denied", async () => {
    const owner = await register("dono-mover");
    const marina = await register("marina-mover");
    const target = await guest("alvo-mover");

    owner.send({ type: "create-room", code: "ORIGEM" });
    await owner.expect((message) => message.type === "room-created");
    owner.send({ type: "create-room", code: "DESTINO" });
    await owner.expect((message) => message.type === "room-created");

    await enter(owner, "ORIGEM");
    await enter(marina, "ORIGEM");
    await enter(target, "ORIGEM");
    const targetId = target.received.find((message) => message.type === "session")?.id;
    assert.ok(targetId);

    // Owner.
    owner.send({ type: "mover-membro", para: targetId, sala: "DESTINO" });
    const movedJoin = await target.expect(
      (message) =>
        message.type === "room-joined" && message.room.code === "DESTINO",
    );
    assert.equal(movedJoin.movido, true);
    const confirmation = await owner.expect(
      (message) => message.type === "membro-movido" && message.id === targetId,
    );
    assert.equal(confirmation.sala, "DESTINO");
    await enter(target, "ORIGEM");

    // Member without permission.
    marina.send({ type: "mover-membro", para: targetId, sala: "DESTINO" });
    const denied = await marina.expect(
      (message) =>
        message.type === "sala:erro" || message.type === "error",
    );
    assert.match(denied.message, /permiss/i);

    // Anyone can move themselves, even without the role permission.
    const marinaId = marina.received.find(
      (message) => message.type === "session",
    )?.id;
    marina.send({ type: "mover-membro", para: marinaId, sala: "DESTINO" });
    const selfJoin = await marina.expect(
      (message) =>
        message.type === "room-joined" && message.room.code === "DESTINO",
    );
    assert.equal(selfJoin.movido, true);

    // Explicit role permission.
    owner.send({
      type: "cargo:criar",
      nome: "Movimentador",
      cor: "#c7f277",
      permissoes: ["mover_membros"],
    });
    const created = await owner.expect(
      (message) => message.type === "cargo:criado",
    );
    owner.send({
      type: "membro:atribuir",
      contaId: marina.profile.id,
      cargoId: created.cargo.id,
    });
    await owner.expect((message) => message.type === "membro:atualizado");
    await wait(500);

    marina.send({ type: "mover-membro", para: targetId, sala: "DESTINO" });
    await target.expect(
      (message) =>
        message.type === "room-joined" && message.room.code === "DESTINO",
    );
  });
});
