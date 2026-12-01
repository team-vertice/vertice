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
const folder = mkdtempSync(join(tmpdir(), "vertice-bots-grupo-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
process.env.VERTICE_ADMIN_PORT = "0";
process.env.VERTICE_ADMIN_SENHA = "senha-do-painel-123";
// The owner is the one who can change the group's permissions.
process.env.VERTICE_DONO = "maicon";
const { startVerticeServer } = await import("./server.js");

let server;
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
  throw new Error(`did not arrive: ${oque}`);
};

const send = (message) => humano.send(JSON.stringify(message));

const doPainel = (path, opcoes = {}) =>
  fetch(`http://127.0.0.1:${server.painel.port}${path}`, {
    ...opcoes,
    headers: {
      Authorization: `Basic ${Buffer.from("admin:senha-do-painel-123").toString("base64")}`,
      ...(opcoes.headers ?? {}),
    },
  });

const GRUPO = "privadas";

before(async () => {
  server = await startVerticeServer({ port: 0, chat: { dataDir: folder } });

  humano = new WebSocket(`ws://127.0.0.1:${server.port}`);
  humano.on("message", (bruto) => doHumano.push(JSON.parse(String(bruto))));
  await new Promise((r) => humano.once("open", r));
  send({ type: "client", protocol: 2, version: "2.10.1" });
  await esperar(doHumano, (m) => m.type === "session");
  send({ type: "register", username: "maicon", password: "senha-boa-123" });
  const auth = await esperar(doHumano, (m) => m.type === "auth");
  await esperar(doHumano, (m) => m.type === "authenticated");
  assert.equal(auth.profile.owner, true, "the owner is the one who changes the group");

  // Customized rooms, without your own permission: the group is in charge.
  send({ type: "create-room", code: "RADIO", name: "Radio", kind: "texto" });
  await esperar(doHumano, (m) => m.type === "room-created" && m.code === "RADIO");
  send({ type: "create-room", code: "EQUIPE", name: "Equipe", kind: "voz" });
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

  // Both rooms inside one group.
  send({
    type: "room:groups:save",
    layout: {
      grupos: [{ id: GRUPO, nome: "Privadas", salas: ["RADIO", "EQUIPE"] }],
      soltas: [],
    },
  });
  await esperar(doHumano, (m) => m.type === "room:groups");

  const grupoPerm = (alvo, key, value) =>
    send({ type: "room:group:permission", grupoId: GRUPO, alvo, chave: key, valor: value });
  grupoPerm("@all", "acessar", "negar");
  grupoPerm("@all", "conversar", "negar");
  grupoPerm(`conta:${auth.profile.id}`, "acessar", "permitir");
  grupoPerm(`conta:${auth.profile.id}`, "conversar", "permitir");
  // No exception for the bot on purpose: it doesn't need any. The room inherits (without this,
  // the group's permissions do not apply to it).
  for (const code of ["RADIO", "EQUIPE"])
    send({ type: "room:inherit", code, herdar: true });
  await new Promise((r) => setTimeout(r, 500));

  const session = (
    await (
      await fetch(`http://127.0.0.1:${server.port}/api/bots/session`, {
        method: "POST",
        headers: { Authorization: `Bot ${criado.token}` },
      })
    ).json()
  ).session;
  gateway = new WebSocket(`ws://127.0.0.1:${server.port}/bots/gateway`);
  gateway.on("message", (bruto) => doBot.push(JSON.parse(String(bruto))));
  await new Promise((r) => gateway.once("open", r));
  gateway.send(JSON.stringify({ op: 2, d: { session: session, intents: ["MESSAGES"] } }));

  // The owner enters the voice of the room he inherits and begins to read the text.
  send({ type: "join-room", code: "EQUIPE" });
  await esperar(doHumano, (m) => m.type === "room-joined" && m.room?.code === "EQUIPE");
  send({ type: "chat:peek", room: "RADIO" });
  await esperar(doHumano, (m) => m.type === "chat:history" && m.room === "RADIO");
});

after(async () => {
  gateway?.terminate();
  humano?.terminate();
  await server.close();
  rmSync(folder, { recursive: true, force: true });
  delete process.env.VERTICE_DONO;
});

describe("room that inherits group permissions", () => {
  it("the bot joins text and voice without any exception", async () => {
    const pronto = await esperar(doBot, (m) => m.t === "ready");
    assert.deepEqual(pronto.d.listening, ["RADIO"]);

    send({ type: "chat:send", messageText: "!ping", idLocal: "g1" });
    const event = await esperar(
      doBot,
      (m) => m.t === "message.created" && m.d.text === "!ping",
    );
    assert.equal(event.d.room, "RADIO");

    gateway.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "EQUIPE" } }));
    const joined = await esperar(doBot, (m) => m.t === "voice.joined");
    assert.equal(joined.d.code, "EQUIPE");
    await esperar(
      doHumano,
      (m) => m.type === "peer-joined" && /grupo/i.test(m.peer?.displayName ?? ""),
      5000,
      "o dono ver o bot entrar",
    );
  });

  it("with the group closed (@all deny), the bot keeps playing", async () => {
    // The room inherits: closing @all in the group closes the text and voice for people.
    send({ type: "room:group:permission", grupoId: "privadas", alvo: "@all", chave: "acessar", valor: "negar" });
    send({ type: "room:group:permission", grupoId: "privadas", alvo: "@all", chave: "conversar", valor: "negar" });
    await new Promise((r) => setTimeout(r, 500));

    assert.equal(
      doBot.some((m) => m.t === "voice.left"),
      false,
      "grupo fechado não tira o bot da voz",
    );

    // And the text continues to arrive (the owner continues to be able to speak for the
    // exception).
    send({ type: "chat:send", messageText: "!ping2", idLocal: "g2" });
    const event = await esperar(
      doBot,
      (m) => m.t === "message.created" && m.d.text === "!ping2",
      5000,
      "o texto com o grupo fechado",
    );
    assert.equal(event.d.room, "RADIO");
  });

  it("disabling inheritance also changes nothing for the bot", async () => {
    for (const code of ["RADIO", "EQUIPE"]) send({ type: "room:inherit", code, herdar: false });
    await new Promise((r) => setTimeout(r, 400));

    gateway.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "EQUIPE" } }));
    const joined = await esperar(
      doBot,
      (m) => m.t === "voice.joined" && m.d.code === "EQUIPE",
      5000,
      "entrar de novo",
    );
    assert.equal(joined.d.code, "EQUIPE");
  });
});
