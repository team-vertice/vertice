// Who sees a channel, with the real server (SQLite, VERTICE_AUTH= server): the list of
// accounts with `acessar`, the connected visitor and the point green of those who are online —
// even when their presence changes on its own.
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
const folder = mkdtempSync(join(tmpdir(), "vertice-pessoas-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
const { startVerticeServer } = await import("./server.js");

const PASSWORD = "senha-boa-123";
const ROOM = "MURAL";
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
  await c.esperar((m) => m.type === "authenticated");
  return c;
}

async function guest(name) {
  const c = await client();
  c.falar({ type: "guest", guestName: name });
  await c.esperar((m) => m.type === "authenticated");
  return c;
}

describe("who can see the channel", () => {
  let owner;
  let marina;
  let visita;

  before(async () => {
    owner = await registrar("dono");
    marina = await registrar("marina");
    visita = await guest("visita");
    owner.falar({ type: "create-room", code: ROOM, roomName: "Mural", kind: "text" });
    await owner.esperar((m) => m.type === "room:opened" && m.code === ROOM);
  });

  it("lists the accounts with access and the guest, all online", async () => {
    owner.falar({ type: "room:people", code: ROOM });
    const list = await owner.esperar((m) => m.type === "room:people" && m.code === ROOM);
    const porNome = Object.fromEntries(list.people.map((p) => [p.userName, p]));

    assert.deepEqual(Object.keys(porNome).sort(), ["dono", "marina", "visita"]);
    assert.equal(porNome.dono.owner, true);
    assert.equal(porNome.dono.role.name, "Dono");
    assert.equal(porNome.marina.online, true);
    assert.equal(porNome.visita.online, true);
    assert.equal(porNome.visita.guest, true);
  });

  it("translates the server-wide list to the same contract as the room", async () => {
    owner.falar({ type: "server:people" });
    const list = await owner.esperar(
      (m) => m.type === "room:people" && m.code === "",
    );
    const dono = list.people.find((p) => p.userName === "dono");
    assert.ok(dono, "the owner is in the server-wide list");
    assert.equal(dono.displayName, "dono");
    assert.equal(dono.usuario, undefined);
    assert.equal(dono.exibicao, undefined);
    assert.equal(dono.owner, true);
    assert.equal(dono.role.name, "Dono");
    assert.equal(
      list.people.find((p) => p.userName === "visita")?.guest,
      true,
    );
  });

  it("the status chosen by an account arrives in the people list", async () => {
    marina.falar({ type: "status", status: "invisible" });
    const atualizada = await owner.esperar(
      (m) =>
        m.type === "room:people" &&
        m.code === ROOM &&
        m.people.some(
          (p) => p.userName === "marina" && p.status === "invisible",
        ),
    );
    const pessoa = atualizada.people.find((p) => p.userName === "marina");
    assert.equal(pessoa.online, true);
    assert.equal(pessoa.status, "invisible");
  });

  it("whoever drops appears offline without asking again", async () => {
    marina.ws.close();
    // The server notifies who has the list open; nothing new order.
    const atualizada = await owner.esperar(
      (m) =>
        m.type === "room:people" &&
        m.code === ROOM &&
        m.people.some((p) => p.userName === "marina" && !p.online),
    );
    assert.equal(atualizada.people.find((p) => p.userName === "dono").online, true);
  });

  it("@all closing access removes the room from the list for non-managers", async () => {
    owner.falar({
      type: "room:permission",
      code: ROOM,
      target: "@all",
      key: "acessar",
      value: "negar",
    });
    await owner.esperar(
      (m) => m.type === "room:permissions" && m.code === ROOM && m.permissions?.["@all"]?.acessar === "negar",
    );

    owner.falar({ type: "room:people", code: ROOM });
    const list = await owner.esperar(
      (m) => m.type === "room:people" && m.code === ROOM && m.people.length === 1,
    );
    assert.equal(list.people[0].userName, "dono");

    // The visitor has lost access: he cannot even request the list.
    visita.falar({ type: "room:people", code: ROOM });
    const recusa = await visita.esperar(
      (m) => m.type === "room:people" && m.code === ROOM && m.error,
    );
    assert.match(recusa.error, /não enxerga/i);
    assert.deepEqual(recusa.people, []);
  });
});
