// Group inheritance: the room does not have its own permissions and inherits those of the
// group. For the bot this is irrelevant — it has the Owner's access, and the token is what
// limits it. After closing the group, he continues listening and playing.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
const pasta = mkdtempSync(join(tmpdir(), "vertice-bots-grupo-"));
process.env.VERTICE_CHAT_DADOS = pasta;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
process.env.VERTICE_ADMIN_PORT = "0";
process.env.VERTICE_ADMIN_SENHA = "senha-do-painel-123";
// The owner is the one who can change the group's permissions.
process.env.VERTICE_DONO = "maicon";
const { startVerticeServer } = await import("./server.js");

let servidor;
let humano;
let gateway;
let idDoBot;
const doHumano = [];
const doBot = [];

const esperar = async (caixa, teste, ms = 5000, oque = "evento") => {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    const achada = [...caixa].reverse().find(teste);
    if (achada) return achada;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`não chegou: ${oque}`);
};

const enviar = (message) => humano.send(JSON.stringify(message));

const doPainel = (caminho, opcoes = {}) =>
  fetch(`http://127.0.0.1:${servidor.painel.porta}${caminho}`, {
    ...opcoes,
    headers: {
      Authorization: `Basic ${Buffer.from("admin:senha-do-painel-123").toString("base64")}`,
      ...(opcoes.headers ?? {}),
    },
  });

const GRUPO = "privadas";

before(async () => {
  servidor = await startVerticeServer({ port: 0, chat: { dataDir: pasta } });

  humano = new WebSocket(`ws://127.0.0.1:${servidor.port}`);
  humano.on("message", (bruto) => doHumano.push(JSON.parse(String(bruto))));
  await new Promise((r) => humano.once("open", r));
  enviar({ type: "cliente", protocolo: 1, versao: "teste" });
  await esperar(doHumano, (m) => m.type === "session");
  enviar({ type: "register", username: "maicon", password: "senha-boa-123" });
  const auth = await esperar(doHumano, (m) => m.type === "auth");
  await esperar(doHumano, (m) => m.type === "authenticated");
  assert.equal(auth.perfil.dono, true, "o dono é quem mexe no grupo");

  // Customized rooms, without your own permission: the group is in charge.
  enviar({ type: "create-room", code: "RADIO", name: "Radio", kind: "texto" });
  await esperar(doHumano, (m) => m.type === "room-created" && m.code === "RADIO");
  enviar({ type: "create-room", code: "EQUIPE", name: "Equipe", kind: "voz" });
  await esperar(doHumano, (m) => m.type === "room-created" && m.code === "EQUIPE");

  const criado = await (
    await doPainel("/api/bots", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Vertice-Admin": "1" },
      body: JSON.stringify({
        nome: "Radio Grupo",
        canaisTexto: [{ code: "RADIO", prefixo: "!" }],
        canaisVoz: ["EQUIPE"],
        intents: ["MESSAGES"],
      }),
    })
  ).json();
  idDoBot = criado.bot.id;

  // As duas salas dentro de um grupo.
  enviar({
    type: "sala:grupos:salvar",
    layout: {
      grupos: [{ id: GRUPO, nome: "Privadas", salas: ["RADIO", "EQUIPE"] }],
      soltas: [],
    },
  });
  await esperar(doHumano, (m) => m.type === "sala:grupos");

  const grupoPerm = (alvo, key, value) =>
    enviar({ type: "sala:grupo:permissao", grupoId: GRUPO, alvo, chave: key, valor: value });
  grupoPerm("@all", "acessar", "negar");
  grupoPerm("@all", "conversar", "negar");
  grupoPerm(`conta:${auth.perfil.id}`, "acessar", "permitir");
  grupoPerm(`conta:${auth.perfil.id}`, "conversar", "permitir");
  // No exception for the bot on purpose: it doesn't need any. The room inherits (without this,
  // the group's permissions do not apply to it).
  for (const code of ["RADIO", "EQUIPE"])
    enviar({ type: "sala:herdar", code, herdar: true });
  await new Promise((r) => setTimeout(r, 500));

  const session = (
    await (
      await fetch(`http://127.0.0.1:${servidor.port}/api/bots/session`, {
        method: "POST",
        headers: { Authorization: `Bot ${criado.token}` },
      })
    ).json()
  ).sessao;
  gateway = new WebSocket(`ws://127.0.0.1:${servidor.port}/bots/gateway`);
  gateway.on("message", (bruto) => doBot.push(JSON.parse(String(bruto))));
  await new Promise((r) => gateway.once("open", r));
  gateway.send(JSON.stringify({ op: 2, d: { sessao: session, intents: ["MESSAGES"] } }));

  // The owner enters the voice of the room he inherits and begins to read the text.
  enviar({ type: "join-room", code: "EQUIPE" });
  await esperar(doHumano, (m) => m.type === "room-joined" && m.room?.code === "EQUIPE");
  enviar({ type: "chat:espiar", sala: "RADIO" });
  await esperar(doHumano, (m) => m.type === "chat:historico" && m.sala === "RADIO");
});

after(async () => {
  gateway?.terminate();
  humano?.terminate();
  await servidor.close();
  rmSync(pasta, { recursive: true, force: true });
  delete process.env.VERTICE_DONO;
});

describe("sala que herda permissões do grupo", () => {
  it("o bot entra no texto e na voz sem exceção nenhuma", async () => {
    const pronto = await esperar(doBot, (m) => m.t === "ready");
    assert.deepEqual(pronto.d.ouvindo, ["RADIO"]);

    enviar({ type: "chat:enviar", texto: "!ping", idLocal: "g1" });
    const event = await esperar(
      doBot,
      (m) => m.t === "message.created" && m.d.texto === "!ping",
    );
    assert.equal(event.d.sala, "RADIO");

    gateway.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "EQUIPE" } }));
    const entrou = await esperar(doBot, (m) => m.t === "voice.joined");
    assert.equal(entrou.d.code, "EQUIPE");
    await esperar(
      doHumano,
      (m) => m.type === "peer-joined" && /grupo/i.test(m.peer?.name ?? ""),
      5000,
      "o dono ver o bot entrar",
    );
  });

  it("fechado o grupo (@all negar), o bot continua tocando", async () => {
    // The room inherits: closing @all in the group closes the text and voice for people.
    enviar({ type: "sala:grupo:permissao", grupoId: "privadas", alvo: "@all", chave: "acessar", valor: "negar" });
    enviar({ type: "sala:grupo:permissao", grupoId: "privadas", alvo: "@all", chave: "conversar", valor: "negar" });
    await new Promise((r) => setTimeout(r, 500));

    assert.equal(
      doBot.some((m) => m.t === "voice.left"),
      false,
      "grupo fechado não tira o bot da voz",
    );

    // And the text continues to arrive (the owner continues to be able to speak for the
    // exception).
    enviar({ type: "chat:enviar", texto: "!ping2", idLocal: "g2" });
    const event = await esperar(
      doBot,
      (m) => m.t === "message.created" && m.d.texto === "!ping2",
      5000,
      "o texto com o grupo fechado",
    );
    assert.equal(event.d.sala, "RADIO");
  });

  it("desligar a herança também não muda nada para o bot", async () => {
    for (const code of ["RADIO", "EQUIPE"]) enviar({ type: "sala:herdar", code, herdar: false });
    await new Promise((r) => setTimeout(r, 400));

    gateway.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "EQUIPE" } }));
    const entrou = await esperar(
      doBot,
      (m) => m.t === "voice.joined" && m.d.code === "EQUIPE",
      5000,
      "entrar de novo",
    );
    assert.equal(entrou.d.code, "EQUIPE");
  });
});
