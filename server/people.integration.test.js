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

describe("who can see the channel", () => {
  let owner;
  let marina;
  let visita;

  before(async () => {
    owner = await registrar("dono");
    marina = await registrar("marina");
    visita = await guest("visita");
    owner.falar({ type: "create-room", code: ROOM, name: "Mural", kind: "texto" });
    await owner.esperar((m) => m.type === "sala-aberta" && m.code === ROOM);
  });

  it("lists the accounts with access and the guest, all online", async () => {
    owner.falar({ type: "sala:pessoas", code: ROOM });
    const list = await owner.esperar((m) => m.type === "sala:pessoas" && m.code === ROOM);
    const porNome = Object.fromEntries(list.pessoas.map((p) => [p.usuario, p]));

    assert.deepEqual(Object.keys(porNome).sort(), ["dono", "marina", "visita"]);
    assert.equal(porNome.dono.dono, true);
    assert.equal(porNome.dono.cargo.nome, "Dono");
    assert.equal(porNome.marina.online, true);
    assert.equal(porNome.visita.online, true);
    assert.equal(porNome.visita.visitante, true);
  });

  it("the status chosen by an account arrives in the people list", async () => {
    marina.falar({ type: "status", status: "invisivel" });
    const atualizada = await owner.esperar(
      (m) =>
        m.type === "sala:pessoas" &&
        m.code === ROOM &&
        m.pessoas.some(
          (p) => p.usuario === "marina" && p.status === "invisivel",
        ),
    );
    const pessoa = atualizada.pessoas.find((p) => p.usuario === "marina");
    assert.equal(pessoa.online, true);
    assert.equal(pessoa.status, "invisivel");
  });

  it("whoever drops appears offline without asking again", async () => {
    marina.ws.close();
    // The server notifies who has the list open; nothing new order.
    const atualizada = await owner.esperar(
      (m) =>
        m.type === "sala:pessoas" &&
        m.code === ROOM &&
        m.pessoas.some((p) => p.usuario === "marina" && !p.online),
    );
    assert.equal(atualizada.pessoas.find((p) => p.usuario === "dono").online, true);
  });

  it("@all closing access removes the room from the list for non-managers", async () => {
    owner.falar({
      type: "sala:permissao",
      code: ROOM,
      alvo: "@all",
      chave: "acessar",
      valor: "negar",
    });
    await owner.esperar(
      (m) => m.type === "sala:permissoes" && m.code === ROOM && m.permissoes?.["@all"]?.acessar === "negar",
    );

    owner.falar({ type: "sala:pessoas", code: ROOM });
    const list = await owner.esperar(
      (m) => m.type === "sala:pessoas" && m.code === ROOM && m.pessoas.length === 1,
    );
    assert.equal(list.pessoas[0].usuario, "dono");

    // The visitor has lost access: he cannot even request the list.
    visita.falar({ type: "sala:pessoas", code: ROOM });
    const recusa = await visita.esperar(
      (m) => m.type === "sala:pessoas" && m.code === ROOM && m.erro,
    );
    assert.match(recusa.erro, /não enxerga/i);
    assert.deepEqual(recusa.pessoas, []);
  });
});
