// Group permissions and optional inheritance per room, with the real server (SQLite,
// VERTICE_AUTH=server): group keeps exceptions, room chooses inherit (and can go back), and
// the room exception always beats the group exception.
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
const folder = mkdtempSync(join(tmpdir(), "vertice-grupos-permissoes-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
const { startVerticeServer } = await import("./server.js");

const PASSWORD = "senha-boa-123";
const ROOM = "COFRE";
const GRUPO = "g-voz";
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
  speak({ type: "client", protocol: 2, version: "2.10.1" });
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

const naLista = (m, codigo) =>
  m.type === "rooms" && m.rooms.some((room) => room.code === codigo);
const foraDaLista = (m, codigo) =>
  m.type === "rooms" && !m.rooms.some((room) => room.code === codigo);

describe("group permissions and per-room inheritance", () => {
  let owner;
  let marina;

  before(async () => {
    owner = await registrar("dono");
    owner.falar({ type: "create-room", code: ROOM });
    await owner.esperar((m) => m.type === "room-created" && m.code === ROOM);
    await owner.esperar((m) => m.type === "room-joined" && m.room.code === ROOM);

    // The room lives in the group: it is the layout that the Owner saves.
    owner.falar({
      type: "room:groups:save",
      layout: { groups: [{ id: GRUPO, groupName: "Salas de voz", rooms: [ROOM] }], loose: [] },
    });
    await owner.esperar(
      (m) => m.type === "room:groups" && m.layout?.groups?.[0]?.rooms?.[0] === ROOM,
    );

    marina = await registrar("marina");
  });

  it("whoever is not Owner or Administrator cannot change group permissions", async () => {
    marina.falar({
      type: "room:group:permission",
      groupId: GRUPO,
      target: "@all",
      key: "acessar",
      value: "negar",
    });
    const error = await marina.esperar(
      (m) => m.type === "room:error" && /Dono|Administrador/i.test(m.message),
    );
    assert.ok(error);

    marina.falar({ type: "room:group:permissions", groupId: GRUPO });
    const erroLeitura = await marina.esperar(
      (m) => m.type === "room:error" && /Dono|Administrador/i.test(m.message),
    );
    assert.ok(erroLeitura);
  });

  it("the Owner reads and sets group exceptions", async () => {
    owner.falar({ type: "room:group:permissions", groupId: GRUPO });
    const resposta = await owner.esperar(
      (m) => m.type === "room:group:permissions" && m.groupId === GRUPO,
    );
    assert.deepEqual(resposta.permissions, {});
    assert.equal(resposta.name, "Salas de voz");
    assert.ok(resposta.roles.some((role) => role.id === "membro"));

    owner.falar({
      type: "room:group:permission",
      groupId: GRUPO,
      target: "@all",
      key: "acessar",
      value: "negar",
    });
    const updated = await owner.esperar(
      (m) =>
        m.type === "room:group:permissions" &&
        m.groupId === GRUPO &&
        m.permissions?.["@all"]?.acessar === "negar",
    );
    assert.ok(updated);
  });

  it("while the room does not inherit, the group changes nothing in it", async () => {
    // The room remains open: inheritance is a separate, disconnected option.
    const list = await marina.esperar((m) => naLista(m, ROOM));
    assert.ok(list);
    marina.falar({ type: "join-room", code: ROOM });
    await marina.esperar((m) => m.type === "room-joined" && m.room.code === ROOM);
    marina.falar({ type: "leave-room" });
    // Leaving does not send a receipt; the slack allows the server to close the slot before
    // the next step (the Owner is still in the room, so it is not empty).
    await new Promise((r) => setTimeout(r, 60));
  });

  it("enabling inheritance applies the group: those who cannot join stay out", async () => {
    owner.falar({ type: "room:inherit", code: ROOM, inherit: true });
    const resposta = await owner.esperar(
      (m) => m.type === "room:permissions" && m.code === ROOM && m.inheritsGroup === true,
    );
    assert.equal(resposta.group?.id, GRUPO);
    assert.deepEqual(resposta.group?.permissions, { "@all": { acessar: "negar" } });
    // The room only holds its own exceptions: inheritance is a layer.
    assert.deepEqual(resposta.permissions, {});

    const fora = await marina.esperar((m) => foraDaLista(m, ROOM));
    assert.ok(fora, "a sala trancada pelo grupo some da lista");
    marina.falar({ type: "join-room", code: ROOM });
    await marina.esperar((m) => m.type === "access-denied" && m.code === ROOM);
  });

  it("the room exception beats the group's (an allowed role still joins)", async () => {
    owner.falar({
      type: "room:permission",
      code: ROOM,
      target: "cargo:membro",
      key: "acessar",
      value: "permitir",
    });
    await owner.esperar(
      (m) =>
        m.type === "room:permissions" &&
        m.code === ROOM &&
        m.permissions?.["cargo:membro"]?.acessar === "permitir",
    );
    const deVolta = await marina.esperar((m) => naLista(m, ROOM));
    assert.ok(deVolta, "a exceção da sala devolve o acesso");
    marina.falar({ type: "join-room", code: ROOM });
    await marina.esperar((m) => m.type === "room-joined" && m.room.code === ROOM);
  });

  it("whoever loses access with the change is removed immediately", async () => {
    // Marina is in for the role; taking the role leaves her alone with the group (@all
    // denies).
    owner.falar({
      type: "room:permission",
      code: ROOM,
      target: "cargo:membro",
      key: "acessar",
      value: null,
    });
    const removida = await marina.esperar(
      (m) => m.type === "access-removed" && m.code === ROOM,
    );
    assert.match(removida.message, /acesso/i);
  });

  it("disabling inheritance restores what the room was before (reversible)", async () => {
    owner.falar({ type: "room:inherit", code: ROOM, inherit: false });
    const resposta = await owner.esperar(
      (m) => m.type === "room:permissions" && m.code === ROOM && m.inheritsGroup === false,
    );
    assert.ok(resposta);
    const deVolta = await marina.esperar((m) => naLista(m, ROOM));
    assert.ok(deVolta, "sem herança, vale só o que está na sala (aberta)");
  });

  it("only those who organize the groups see their exceptions in the layout", async () => {
    owner.falar({ type: "room:groups" });
    const doDono = await owner.esperar(
      (m) => m.type === "room:groups" && m.layout?.groups?.[0]?.permissions,
    );
    assert.deepEqual(doDono.layout.groups[0].permissions, { "@all": { acessar: "negar" } });

    marina.falar({ type: "room:groups" });
    const daMarina = await marina.esperar(
      (m) => m.type === "room:groups" && m.layout?.groups?.[0]?.rooms?.[0] === ROOM,
    );
    assert.equal(daMarina.layout.groups[0].permissions, undefined);
  });

  it("a room outside a group cannot inherit", async () => {
    owner.falar({ type: "create-room", code: "SOLTA1" });
    await owner.esperar((m) => m.type === "room-created" && m.code === "SOLTA1");
    owner.falar({ type: "room:inherit", code: "SOLTA1", inherit: true });
    const error = await owner.esperar((m) => m.type === "room:error" && m.code === "SOLTA1");
    assert.match(error.message, /não está em nenhum grupo/i);
  });
});
