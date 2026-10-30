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
const pasta = mkdtempSync(join(tmpdir(), "vertice-grupos-permissoes-"));
process.env.VERTICE_CHAT_DADOS = pasta;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
const { startVerticeServer } = await import("./server.js");

const SENHA = "senha-boa-123";
const SALA = "COFRE";
const GRUPO = "g-voz";
let servidor;
const abertos = [];

before(async () => {
  servidor = await startVerticeServer({ port: 0, chat: { dataDir: pasta } });
});

after(async () => {
  for (const ws of abertos) ws.terminate();
  await servidor.close();
  delete process.env.VERTICE_AUTH;
  delete process.env.VERTICE_JWT_SEGREDO;
  rmSync(pasta, { recursive: true, force: true });
});

async function cliente() {
  const ws = new WebSocket(`ws://localhost:${servidor.port}`);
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
    throw new Error("não chegou a mensagem esperada");
  };
  speak({ type: "cliente", protocolo: 1, versao: "teste" });
  await esperar((m) => m.type === "auth-config");
  return { ws, falar: speak, esperar, recebidas: received };
}

async function registrar(name) {
  const c = await cliente();
  c.falar({ type: "register", username: name, password: SENHA });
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
    owner.falar({ type: "create-room", code: SALA });
    await owner.esperar((m) => m.type === "room-created" && m.code === SALA);
    await owner.esperar((m) => m.type === "room-joined" && m.room.code === SALA);

    // The room lives in the group: it is the layout that the Owner saves.
    owner.falar({
      type: "sala:grupos:salvar",
      layout: { grupos: [{ id: GRUPO, nome: "Salas de voz", salas: [SALA] }], soltas: [] },
    });
    await owner.esperar(
      (m) => m.type === "sala:grupos" && m.layout?.grupos?.[0]?.salas?.[0] === SALA,
    );

    marina = await registrar("marina");
  });

  it("whoever is not Owner or Administrator cannot change group permissions", async () => {
    marina.falar({
      type: "sala:grupo:permissao",
      grupoId: GRUPO,
      alvo: "@all",
      chave: "acessar",
      valor: "negar",
    });
    const error = await marina.esperar(
      (m) => m.type === "sala:erro" && /Dono|Administrador/i.test(m.message),
    );
    assert.ok(error);

    marina.falar({ type: "sala:grupo:permissoes", grupoId: GRUPO });
    const erroLeitura = await marina.esperar(
      (m) => m.type === "sala:erro" && /Dono|Administrador/i.test(m.message),
    );
    assert.ok(erroLeitura);
  });

  it("the Owner reads and sets group exceptions", async () => {
    owner.falar({ type: "sala:grupo:permissoes", grupoId: GRUPO });
    const resposta = await owner.esperar(
      (m) => m.type === "sala:grupo:permissoes" && m.grupoId === GRUPO,
    );
    assert.deepEqual(resposta.permissoes, {});
    assert.equal(resposta.nome, "Salas de voz");
    assert.ok(resposta.cargos.some((role) => role.id === "membro"));

    owner.falar({
      type: "sala:grupo:permissao",
      grupoId: GRUPO,
      alvo: "@all",
      chave: "acessar",
      valor: "negar",
    });
    const updated = await owner.esperar(
      (m) =>
        m.type === "sala:grupo:permissoes" &&
        m.grupoId === GRUPO &&
        m.permissoes?.["@all"]?.acessar === "negar",
    );
    assert.ok(updated);
  });

  it("while the room does not inherit, the group changes nothing in it", async () => {
    // The room remains open: inheritance is a separate, disconnected option.
    const list = await marina.esperar((m) => naLista(m, SALA));
    assert.ok(list);
    marina.falar({ type: "join-room", code: SALA });
    await marina.esperar((m) => m.type === "room-joined" && m.room.code === SALA);
    marina.falar({ type: "leave-room" });
    // Leaving does not send a receipt; the slack allows the server to close the slot before
    // the next step (the Owner is still in the room, so it is not empty).
    await new Promise((r) => setTimeout(r, 60));
  });

  it("enabling inheritance applies the group: those who cannot join stay out", async () => {
    owner.falar({ type: "sala:herdar", code: SALA, herdar: true });
    const resposta = await owner.esperar(
      (m) => m.type === "sala:permissoes" && m.code === SALA && m.herdaGrupo === true,
    );
    assert.equal(resposta.grupo?.id, GRUPO);
    assert.deepEqual(resposta.grupo?.permissoes, { "@all": { acessar: "negar" } });
    // The room only holds its own exceptions: inheritance is a layer.
    assert.deepEqual(resposta.permissoes, {});

    const fora = await marina.esperar((m) => foraDaLista(m, SALA));
    assert.ok(fora, "a sala trancada pelo grupo some da lista");
    marina.falar({ type: "join-room", code: SALA });
    await marina.esperar((m) => m.type === "acesso-negado" && m.code === SALA);
  });

  it("the room exception beats the group's (an allowed role still joins)", async () => {
    owner.falar({
      type: "sala:permissao",
      code: SALA,
      alvo: "cargo:membro",
      chave: "acessar",
      valor: "permitir",
    });
    await owner.esperar(
      (m) =>
        m.type === "sala:permissoes" &&
        m.code === SALA &&
        m.permissoes?.["cargo:membro"]?.acessar === "permitir",
    );
    const deVolta = await marina.esperar((m) => naLista(m, SALA));
    assert.ok(deVolta, "a exceção da sala devolve o acesso");
    marina.falar({ type: "join-room", code: SALA });
    await marina.esperar((m) => m.type === "room-joined" && m.room.code === SALA);
  });

  it("whoever loses access with the change is removed immediately", async () => {
    // Marina is in for the role; taking the role leaves her alone with the group (@all
    // denies).
    owner.falar({
      type: "sala:permissao",
      code: SALA,
      alvo: "cargo:membro",
      chave: "acessar",
      valor: null,
    });
    const removida = await marina.esperar(
      (m) => m.type === "acesso-removido" && m.code === SALA,
    );
    assert.match(removida.message, /acesso/i);
  });

  it("disabling inheritance restores what the room was before (reversible)", async () => {
    owner.falar({ type: "sala:herdar", code: SALA, herdar: false });
    const resposta = await owner.esperar(
      (m) => m.type === "sala:permissoes" && m.code === SALA && m.herdaGrupo === false,
    );
    assert.ok(resposta);
    const deVolta = await marina.esperar((m) => naLista(m, SALA));
    assert.ok(deVolta, "sem herança, vale só o que está na sala (aberta)");
  });

  it("only those who organize the groups see their exceptions in the layout", async () => {
    owner.falar({ type: "sala:grupos" });
    const doDono = await owner.esperar(
      (m) => m.type === "sala:grupos" && m.layout?.grupos?.[0]?.permissoes,
    );
    assert.deepEqual(doDono.layout.grupos[0].permissoes, { "@all": { acessar: "negar" } });

    marina.falar({ type: "sala:grupos" });
    const daMarina = await marina.esperar(
      (m) => m.type === "sala:grupos" && m.layout?.grupos?.[0]?.salas?.[0] === SALA,
    );
    assert.equal(daMarina.layout.grupos[0].permissoes, undefined);
  });

  it("a room outside a group cannot inherit", async () => {
    owner.falar({ type: "create-room", code: "SOLTA1" });
    await owner.esperar((m) => m.type === "room-created" && m.code === "SOLTA1");
    owner.falar({ type: "sala:herdar", code: "SOLTA1", herdar: true });
    const error = await owner.esperar((m) => m.type === "sala:erro" && m.code === "SOLTA1");
    assert.match(error.message, /não está em nenhum grupo/i);
  });
});
