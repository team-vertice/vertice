// Sidebar groups, with the real server (SQLite, VERTICE_AUTH= server): the layout is for the
// server, it goes to everyone and only the Owner/Administrator It can change — the rest just
// looks.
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
const folder = mkdtempSync(join(tmpdir(), "vertice-grupos-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
const { startVerticeServer } = await import("./server.js");

const PASSWORD = "senha-boa-123";
let server;
const abertos = [];

const LAYOUT = {
  grupos: [
    { id: "g-voz", nome: "Salas de voz", salas: ["PATIO", "MURAL"] },
    { id: "g-texto", nome: "Canais de texto", salas: [] },
  ],
  soltas: ["ESTUDIO"],
};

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
  speak({ type: "cliente", protocolo: 1, versao: "teste" });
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
  c.falar({ type: "guest", name: name });
  await c.esperar((m) => m.type === "authenticated");
  return c;
}

const layoutCom = (size) => (m) => m.type === "sala:grupos" && m.layout?.grupos?.length === size;

describe("grupos da barra lateral", () => {
  let owner;
  let marina;

  before(async () => {
    owner = await registrar("dono");
    marina = await registrar("marina");
  });

  it("starts without groups, and the Owner receives the right to edit", async () => {
    owner.falar({ type: "sala:grupos" });
    const groups = await owner.esperar((m) => m.type === "sala:grupos");
    assert.equal(groups.layout, null);
    assert.equal(groups.podeEditar, true);
  });

  it("the Owner saves it and the layout goes to everyone; only he can edit", async () => {
    owner.falar({ type: "sala:grupos:salvar", layout: LAYOUT });

    const noDono = await owner.esperar(layoutCom(2));
    assert.equal(noDono.podeEditar, true);
    assert.deepEqual(noDono.layout, LAYOUT);

    const naMarina = await marina.esperar(layoutCom(2));
    assert.equal(naMarina.podeEditar, false);
    assert.deepEqual(naMarina.layout, LAYOUT);
  });

  it("anyone who is not an Owner or Administrator does not change anything", async () => {
    marina.falar({ type: "sala:grupos:salvar", layout: { grupos: [], soltas: [] } });
    const error = await marina.esperar((m) => m.type === "sala:erro");
    assert.match(error.message, /Dono ou um Administrador/i);

    marina.falar({ type: "sala:grupos" });
    const atual = await marina.esperar(layoutCom(2));
    assert.deepEqual(atual.layout, LAYOUT);
  });

  it("guest sees groups, but does not edit", async () => {
    const visita = await guest("visita-grupos");
    const aoEntrar = await visita.esperar((m) => m.type === "sala:grupos");
    assert.equal(aoEntrar.podeEditar, false);
    assert.deepEqual(aoEntrar.layout, LAYOUT);

    visita.falar({ type: "sala:grupos:salvar", layout: { grupos: [], soltas: [] } });
    await visita.esperar((m) => m.type === "sala:erro" && /Administrador/i.test(m.message));

    owner.falar({ type: "sala:grupos" });
    const atual = await owner.esperar(layoutCom(2));
    assert.deepEqual(atual.layout, LAYOUT);
  });

  it("the layout is on the bench", async () => {
    const fim = Date.now() + 3000;
    let linha = null;
    while (Date.now() < fim && !linha) {
      const { DatabaseSync } = await import("node:sqlite");
      const connection = new DatabaseSync(join(folder, "salas.sqlite"));
      linha = connection.prepare("select value from room_groups where key = 'layout'").get() ?? null;
      connection.close();
      if (!linha) await new Promise((r) => setTimeout(r, 50));
    }
    assert.ok(linha, "the layout did not reach the database");
    assert.deepEqual(JSON.parse(linha.value), LAYOUT);
  });

  it("before saving, the server cleans: repeated id, room in two places and crooked code", async () => {
    owner.falar({
      type: "sala:grupos:salvar",
      layout: {
        grupos: [
          { id: "g1", nome: "  Um  ", salas: ["patio", "MURAL"] },
          { id: "g1", nome: "repetido", salas: ["PATIO"] },
          { id: "id com espaço", nome: "x", salas: [] },
        ],
        soltas: ["MURAL", "ESTUDIO"],
      },
    });
    const groups = await owner.esperar(
      (m) => m.type === "sala:grupos" && m.layout?.grupos?.[0]?.nome === "Um",
    );
    assert.deepEqual(groups.layout, {
      grupos: [{ id: "g1", nome: "Um", salas: ["PATIO", "MURAL"] }],
      soltas: ["ESTUDIO"],
    });
  });
});
