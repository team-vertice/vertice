// Room VPN state reports: the client answers every `sala:rede:estado` with a
// `sala:rede:conexao`. The server must not rebroadcast an unchanged state,
// otherwise the two messages feed each other forever (the disconnect storm
// seen in vpn.log).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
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
const folder = mkdtempSync(join(tmpdir(), "vertice-vpn-estado-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
const { startVerticeServer } = await import("./server.js");

const PASSWORD = "senha-boa-123";
const ROOM = "MALHA";
let server;
const abertos = [];

before(async () => {
  server = await startVerticeServer({ port: 0, chat: { dataDir: folder } });
});

after(async () => {
  for (const ws of abertos) ws.terminate();
  await server.close();
  delete process.env.VERTICE_AUTH;
  delete process.env.VERTICE_JWT_SEGREDO;
  rmSync(folder, { recursive: true, force: true });
});

async function client() {
  const ws = new WebSocket(`ws://localhost:${server.port}`);
  const received = [];
  ws.on("message", (bruto) => received.push(JSON.parse(String(bruto))));
  abertos.push(ws);
  await new Promise((r) => ws.once("open", r));
  const speak = (m) => ws.send(JSON.stringify(m));
  const esperar = async (teste, ms = 4000) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const achada = [...received].reverse().find(teste);
      if (achada) return achada;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("the expected message did not arrive");
  };
  speak({ type: "client", protocol: 2, version: "2.10.0" });
  await esperar((m) => m.type === "auth-config");
  return { ws, falar: speak, esperar, recebidas: received };
}

async function registrar(name) {
  const c = await client();
  c.falar({ type: "register", username: name, password: PASSWORD });
  await c.esperar((m) => m.type === "auth");
  await c.esperar((m) => m.type === "authenticated");
  return c;
}

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const estados = (c) => c.recebidas.filter((m) => m.type === "room:network:state");
const listas = (c) => c.recebidas.filter((m) => m.type === "rooms");

describe("room VPN state reports", () => {
  let owner;

  before(async () => {
    owner = await registrar("dono");
    owner.falar({ type: "create-room", code: ROOM });
    await owner.esperar((m) => m.type === "room-created" && m.code === ROOM);
    await owner.esperar((m) => m.type === "room-joined" && m.room.code === ROOM);
    owner.falar({
      type: "room:network:set",
      code: ROOM,
      enabled: true,
      capacity: 8,
    });
    await owner.esperar(
      (m) =>
        m.type === "room:network:state" && m.code === ROOM && m.enabled === true,
    );
  });

  it("does not rebroadcast an unchanged disconnected report", async () => {
    owner.recebidas.length = 0;
    for (let i = 0; i < 10; i += 1)
      owner.falar({
        type: "room:network:status",
        code: ROOM,
        connected: false,
      });
    await pausa(400);
    assert.equal(
      estados(owner).length,
      0,
      "an unchanged false report must not rebroadcast the room state",
    );
    assert.equal(
      listas(owner).length,
      0,
      "an unchanged report must not announce the room list to everyone",
    );
  });

  it("broadcasts once when the connection actually changes", async () => {
    owner.recebidas.length = 0;
    owner.falar({
      type: "room:network:status",
      code: ROOM,
      connected: true,
      ip: "10.240.5.9",
    });
    const estado = await owner.esperar(
      (m) => m.type === "room:network:state" && m.code === ROOM,
    );
    assert.equal(estado.connected, 1);

    owner.recebidas.length = 0;
    for (let i = 0; i < 10; i += 1)
      owner.falar({
        type: "room:network:status",
        code: ROOM,
        connected: true,
        ip: "10.240.5.9",
      });
    await pausa(400);
    assert.equal(estados(owner).length, 0);
    assert.equal(listas(owner).length, 0);
  });
});
