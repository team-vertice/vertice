// Sala customizada e fechada para @all: o bot entra pela exceção `conta:<id>`,
// no texto e na voz — e, quando a exceção cai, o acesso acaba **na hora**.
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
let idDaConta;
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

const enviar = (mensagem) => humano.send(JSON.stringify(mensagem));
const permissao = (code, alvo, chave, valor) =>
  enviar({ type: "sala:permissao", code, alvo, chave, valor });

const doPainel = (caminho, opcoes = {}) =>
  fetch(`http://127.0.0.1:${servidor.painel.porta}${caminho}`, {
    ...opcoes,
    headers: {
      Authorization: `Basic ${Buffer.from("admin:senha-do-painel-123").toString("base64")}`,
      ...(opcoes.headers ?? {}),
    },
  });

before(async () => {
  servidor = await startVerticeServer({ port: 0, chat: { dados: pasta } });

  humano = new WebSocket(`ws://127.0.0.1:${servidor.port}`);
  humano.on("message", (bruto) => doHumano.push(JSON.parse(String(bruto))));
  await new Promise((r) => humano.once("open", r));
  enviar({ type: "cliente", protocolo: 1, versao: "teste" });
  await esperar(doHumano, (m) => m.type === "session");
  enviar({ type: "register", username: "maicon", password: "senha-boa-123" });
  const auth = await esperar(doHumano, (m) => m.type === "auth");
  await esperar(doHumano, (m) => m.type === "authenticated");
  idDaConta = auth.perfil.id;

  // Salas customizadas: texto (RADIO) e voz (EQUIPE), as duas fechadas depois.
  enviar({ type: "create-room", code: "RADIO", name: "Radio", kind: "texto" });
  await esperar(doHumano, (m) => m.type === "room-created" && m.code === "RADIO");
  enviar({ type: "create-room", code: "EQUIPE", name: "Equipe", kind: "voz" });
  await esperar(doHumano, (m) => m.type === "room-created" && m.code === "EQUIPE");

  const criado = await (
    await doPainel("/api/bots", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Vertice-Admin": "1" },
      body: JSON.stringify({
        nome: "Radio Privada",
        canaisTexto: [{ code: "RADIO", prefixo: "!" }],
        canaisVoz: ["EQUIPE"],
        intents: ["MESSAGES"],
      }),
    })
  ).json();
  idDoBot = criado.bot.id;

  // @all fora; o dono e o bot entram pela exceção da conta.
  for (const code of ["RADIO", "EQUIPE"]) {
    permissao(code, "@all", "acessar", "negar");
    permissao(code, "@all", "conversar", "negar");
    for (const conta of [idDaConta, idDoBot]) {
      permissao(code, `conta:${conta}`, "acessar", "permitir");
      permissao(code, `conta:${conta}`, "conversar", "permitir");
    }
  }
  await new Promise((r) => setTimeout(r, 400));

  const sessao = (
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
  gateway.send(JSON.stringify({ op: 2, d: { sessao, intents: ["MESSAGES"] } }));

  // O dono entra na voz da sala fechada e volta a ler o texto dela.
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
});

describe("sala fechada para @all", () => {
  it("o bot entra pela exceção da conta e ouve o texto da sala", async () => {
    const pronto = await esperar(doBot, (m) => m.t === "ready", 5000, "ready");
    assert.deepEqual(pronto.d.ouvindo, ["RADIO"]);

    enviar({ type: "chat:enviar", texto: "!ping", idLocal: "p1" });
    const evento = await esperar(
      doBot,
      (m) => m.t === "message.created" && m.d.texto === "!ping",
    );
    assert.equal(evento.d.sala, "RADIO");
    assert.equal(evento.d.autor, "maicon");
  });

  it("entra na voz da sala fechada", async () => {
    gateway.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "EQUIPE" } }));
    const entrou = await esperar(doBot, (m) => m.t === "voice.joined");
    assert.equal(entrou.d.code, "EQUIPE");
  });

  it("tirada a exceção da voz, a entrada é recusada", async () => {
    gateway.send(JSON.stringify({ op: 4, d: { tipo: "voz.sair" } }));
    await esperar(doBot, (m) => m.t === "voice.left");
    permissao("EQUIPE", `conta:${idDoBot}`, "acessar", null);
    await new Promise((r) => setTimeout(r, 300));

    gateway.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "EQUIPE" } }));
    const erro = await esperar(doBot, (m) => m.t === "error" && m.d.codigo === "voz");
    assert.match(erro.d.mensagem, /acesso/i);
  });

  it("tirada a exceção do texto, o bot para de ler na hora", async () => {
    permissao("RADIO", `conta:${idDoBot}`, "acessar", null);
    await new Promise((r) => setTimeout(r, 300));

    const antes = doBot.filter((m) => m.t === "message.created").length;
    enviar({ type: "chat:enviar", texto: "!depois", idLocal: "p2" });
    enviar({ type: "chat:enviar", texto: "!depois2", idLocal: "p3" });
    await new Promise((r) => setTimeout(r, 600));
    assert.equal(
      doBot.filter((m) => m.t === "message.created").length,
      antes,
      "nada de novo depois de fechar a sala",
    );
  });

  it("e o mesmo vale para a menção", async () => {
    const antes = doBot.filter((m) => m.t === "mention").length;
    enviar({ type: "chat:enviar", texto: "@radioprivada oi", idLocal: "p4" });
    await new Promise((r) => setTimeout(r, 600));
    assert.equal(doBot.filter((m) => m.t === "mention").length, antes);
  });
});
