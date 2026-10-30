// The bot has the Owner's access to the rooms — room exception does not lock it. Who limits
// what it achieves is the **token**: the list of channels on the panel, which is worth
// instantly, including for those who are already connected (quit the voice, stop listening).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
const pasta = mkdtempSync(join(tmpdir(), "vertice-bots-restrita-"));
process.env.VERTICE_CHAT_DADOS = pasta;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
process.env.VERTICE_ADMIN_PORT = "0";
process.env.VERTICE_ADMIN_SENHA = "senha-do-painel-123";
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
const permissao = (code, alvo, key, value) =>
  enviar({ type: "sala:permissao", code, alvo, chave: key, valor: value });

const doPainel = (caminho, opcoes = {}) =>
  fetch(`http://127.0.0.1:${servidor.painel.porta}${caminho}`, {
    ...opcoes,
    headers: {
      Authorization: `Basic ${Buffer.from("admin:senha-do-painel-123").toString("base64")}`,
      ...(opcoes.headers ?? {}),
    },
  });

const criarSala = async (code, name, kind, extra = {}) => {
  enviar({ type: "create-room", code, name, kind, ...extra });
  await esperar(doHumano, (m) => m.type === "room-created" && m.code === code);
};

const criarBot = async (name, canais) =>
  (
    await doPainel("/api/bots", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Vertice-Admin": "1" },
      body: JSON.stringify({ nome: name, intents: ["MESSAGES"], ...canais }),
    })
  ).json();

/** Conecta um bot no gateway; devolve o socket e a caixa de eventos dele. */
const conectarBot = async (criado) => {
  const session = (
    await (
      await fetch(`http://127.0.0.1:${servidor.port}/api/bots/session`, {
        method: "POST",
        headers: { Authorization: `Bot ${criado.token}` },
      })
    ).json()
  ).sessao;
  const caixa = [];
  const socket = new WebSocket(`ws://127.0.0.1:${servidor.port}/bots/gateway`);
  socket.on("message", (bruto) => caixa.push(JSON.parse(String(bruto))));
  await new Promise((r) => socket.once("open", r));
  socket.send(JSON.stringify({ op: 2, d: { sessao: session, intents: ["MESSAGES"] } }));
  await esperar(caixa, (m) => m.t === "ready", 5000, "ready");
  return { socket, caixa };
};

before(async () => {
  servidor = await startVerticeServer({ port: 0, chat: { dataDir: pasta } });

  humano = new WebSocket(`ws://127.0.0.1:${servidor.port}`);
  humano.on("message", (bruto) => doHumano.push(JSON.parse(String(bruto))));
  await new Promise((r) => humano.once("open", r));
  enviar({ type: "cliente", protocolo: 1, versao: "teste" });
  await esperar(doHumano, (m) => m.type === "session");
  enviar({ type: "register", username: "maicon", password: "senha-boa-123" });
  await esperar(doHumano, (m) => m.type === "auth");
  await esperar(doHumano, (m) => m.type === "authenticated");

  await criarSala("RADIO", "Radio", "texto");
  await criarSala("EQUIPE", "Equipe", "voz");
  // Room with password: the bot does not enter a password, so it enters directly.
  await criarSala("COFRE", "Cofre", "voz", { password: "segredo" });

  const criado = await criarBot("Radio Livre", {
    canaisTexto: [{ code: "RADIO", prefixo: "!" }],
    canaisVoz: ["EQUIPE", "COFRE"],
  });
  idDoBot = criado.bot.id;

  // All closed to @all and **no** exceptions for the bot.
  for (const code of ["RADIO", "EQUIPE", "COFRE"]) {
    permissao(code, "@all", "acessar", "negar");
    permissao(code, "@all", "conversar", "negar");
  }
  await new Promise((r) => setTimeout(r, 400));

  // Create room changes the human socket room: back to the text channel.
  enviar({ type: "sala:abrir", code: "RADIO" });
  await esperar(doHumano, (m) => m.type === "sala-aberta" && m.code === "RADIO");

  const connection = await conectarBot(criado);
  gateway = connection.socket;
  doBot.push(...connection.caixa);
  gateway.on("message", (bruto) => doBot.push(JSON.parse(String(bruto))));
});

after(async () => {
  gateway?.terminate();
  humano?.terminate();
  await servidor.close();
  rmSync(pasta, { recursive: true, force: true });
});

describe("bot with Owner access", () => {
  it("hears the text of a room closed to @all, with no exception for it", async () => {
    enviar({ type: "chat:enviar", texto: "!ping", idLocal: "p1" });
    const event = await esperar(
      doBot,
      (m) => m.t === "message.created" && m.d.texto === "!ping",
    );
    assert.equal(event.d.sala, "RADIO");
    assert.equal(event.d.autor, "maicon");
  });

  it("joins the voice of the closed room", async () => {
    gateway.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "EQUIPE" } }));
    const entrou = await esperar(doBot, (m) => m.t === "voice.joined");
    assert.equal(entrou.d.code, "EQUIPE");
  });

  it("joins the password-protected room without typing anything", async () => {
    gateway.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "COFRE" } }));
    const entrou = await esperar(
      doBot,
      (m) => m.t === "voice.joined" && m.d.code === "COFRE",
      5000,
      "o cofre",
    );
    assert.equal(entrou.d.code, "COFRE");
  });

  it("keeps hearing and stays in voice when the bot account is denied in the room", async () => {
    permissao("RADIO", `conta:${idDoBot}`, "acessar", "negar");
    permissao("RADIO", `conta:${idDoBot}`, "conversar", "negar");
    await new Promise((r) => setTimeout(r, 300));

    enviar({ type: "chat:enviar", texto: "!depois", idLocal: "p2" });
    const event = await esperar(
      doBot,
      (m) => m.t === "message.created" && m.d.texto === "!depois",
    );
    assert.equal(event.d.sala, "RADIO");
    assert.equal(
      doBot.some((m) => m.t === "voice.left" && m.d.code === "COFRE"),
      false,
      "exceção de sala não tira o bot da voz",
    );
  });
});

describe("the token is what limits it (the panel list)", () => {
  const editar = (id, body) =>
    doPainel(`/api/bots/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "X-Vertice-Admin": "1" },
      body: JSON.stringify(body),
    });

  it("another bot, without the room in its list, neither hears nor joins", async () => {
    await criarSala("PAPO", "Papo", "texto");
    enviar({ type: "sala:abrir", code: "RADIO" });
    await esperar(doHumano, (m) => m.type === "sala-aberta" && m.code === "RADIO");

    const criado = await criarBot("Radio Fechado", {
      canaisTexto: [{ code: "PAPO", prefixo: "!" }],
      canaisVoz: ["PATIO"],
    });
    const outro = await conectarBot(criado);

    // It doesn't hear RADIO (it's not on its list).
    enviar({ type: "chat:enviar", texto: "!ping", idLocal: "p3" });
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(
      outro.caixa.some((m) => m.t === "message.created" && m.d.sala === "RADIO"),
      false,
      "o canal fora da lista do bot não chega nele",
    );

    // And the server refuses entry to the voice outside the list.
    outro.socket.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "EQUIPE" } }));
    const error = await esperar(
      outro.caixa,
      (m) => m.t === "error" && m.d.codigo === "canal",
      5000,
      "recusa por canal",
    );
    assert.match(error.d.mensagem, /não pode entrar em EQUIPE/);
    outro.socket.terminate();
  });

  it("removing the voice room from the panel removes the bot from voice immediately", async () => {
    const antes = doBot.length;
    await editar(idDoBot, { canaisVoz: [] });
    const saiu = await esperar(
      doBot,
      (m) => doBot.indexOf(m) >= antes && m.t === "voice.left" && m.d.code === "COFRE",
      5000,
      "sair do COFRE",
    );
    assert.equal(saiu.d.motivo, "acesso");
  });

  it("removing the text channel from the panel stops the bot from hearing immediately", async () => {
    const antes = doBot.filter((m) => m.t === "message.created").length;
    await editar(idDoBot, { canaisTexto: [{ code: "OUTRO", prefixo: "!" }] });
    await new Promise((r) => setTimeout(r, 300));

    enviar({ type: "chat:enviar", texto: "!sumiu", idLocal: "p4" });
    await new Promise((r) => setTimeout(r, 600));
    assert.equal(doBot.filter((m) => m.t === "message.created").length, antes);
  });

  it("removing an intent from the panel drops the connection", async () => {
    const fechou = new Promise((r) => gateway.once("close", (codigo) => r(codigo)));
    const resposta = await editar(idDoBot, { intents: ["ROOMS"] });
    assert.equal(resposta.status, 200, "o painel aceitou a troca de intents");
    const codigo = await Promise.race([
      fechou,
      new Promise((r) => setTimeout(() => r("sem fechar"), 5000)),
    ]);
    assert.equal(codigo, 4003, "fechou com intent não permitida");
  });
});
