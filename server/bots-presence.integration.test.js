// Video transmission by bot: the media is WebRTC and does not pass through the server, but the
// ad passes. Without `voz.presenca` the client receives the track and does not mount it the
// panel (presence rules, in `client/src/lib/webrtc/stage.ts`).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
const pasta = mkdtempSync(join(tmpdir(), "vertice-bots-presenca-"));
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

const doPainel = (caminho, opcoes = {}) =>
  fetch(`http://127.0.0.1:${servidor.painel.porta}${caminho}`, {
    ...opcoes,
    headers: {
      Authorization: `Basic ${Buffer.from("admin:senha-do-painel-123").toString("base64")}`,
      ...(opcoes.headers ?? {}),
    },
  });

before(async () => {
  servidor = await startVerticeServer({ port: 0, chat: { dataDir: pasta } });

  humano = new WebSocket(`ws://127.0.0.1:${servidor.port}`);
  humano.on("message", (bruto) => doHumano.push(JSON.parse(String(bruto))));
  await new Promise((r) => humano.once("open", r));
  enviar({ type: "cliente", protocolo: 1, versao: "teste" });
  await esperar(doHumano, (m) => m.type === "session");
  enviar({ type: "register", username: "maicon", password: "senha-boa-123" });
  await esperar(doHumano, (m) => m.type === "authenticated");

  enviar({ type: "create-room", code: "CINEMA", name: "Cinema", kind: "voz" });
  await esperar(doHumano, (m) => m.type === "room-created" && m.code === "CINEMA");

  const criado = await (
    await doPainel("/api/bots", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Vertice-Admin": "1" },
      body: JSON.stringify({
        nome: "Cinema Bot",
        canaisTexto: [],
        canaisVoz: ["CINEMA"],
        intents: ["MESSAGES"],
      }),
    })
  ).json();
  idDoBot = criado.bot.id;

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
  await esperar(doBot, (m) => m.t === "ready");

  // The owner enters the room to receive the announcement from inside.
  enviar({ type: "join-room", code: "CINEMA" });
  await esperar(doHumano, (m) => m.type === "room-joined" && m.room?.code === "CINEMA");
});

after(async () => {
  gateway?.terminate();
  humano?.terminate();
  await servidor.close();
  rmSync(pasta, { recursive: true, force: true });
});

describe("voz.presenca (transmissão de vídeo)", () => {
  it("ao entrar na voz, a presença diz que não está transmitindo", async () => {
    gateway.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "CINEMA" } }));
    await esperar(doBot, (m) => m.t === "voice.joined");
    const entrou = await esperar(
      doHumano,
      (m) => m.type === "peer-joined" && m.peer?.id === `bot:${idDoBot}`,
    );
    assert.equal(entrou.peer.screenSharing, false);
    assert.equal(entrou.peer.bot, true);
  });

  it("transmitindo: a sala recebe peer-updated com screenSharing", async () => {
    const antes = doHumano.length;
    gateway.send(JSON.stringify({ op: 4, d: { tipo: "voz.presenca", transmitindo: true } }));
    const updated = await esperar(
      doHumano,
      (m) =>
        doHumano.indexOf(m) >= antes &&
        m.type === "peer-updated" &&
        m.peer?.id === `bot:${idDoBot}`,
      5000,
      "peer-updated do bot",
    );
    assert.equal(updated.peer.screenSharing, true);
    assert.equal(updated.peer.bot, true);
  });

  it("a barra lateral (rooms) mostra a transmissão", async () => {
    // The ad is what triggers `announceRooms`; repeating `true` is idempotent.
    const antes = doHumano.length;
    gateway.send(JSON.stringify({ op: 4, d: { tipo: "voz.presenca", transmitindo: true } }));
    const list = await esperar(
      doHumano,
      (m) => doHumano.indexOf(m) >= antes && m.type === "rooms",
      5000,
      "rooms",
    );
    const room = (list.rooms ?? []).find((item) => item.code === "CINEMA");
    const bot = (room?.participantes ?? []).find((p) => p.id === `bot:${idDoBot}`);
    assert.ok(bot, "o bot aparece na sala");
    assert.equal(bot.screenSharing, true);
  });

  it("parou de transmitir: volta a falso", async () => {
    const antes = doHumano.length;
    gateway.send(JSON.stringify({ op: 4, d: { tipo: "voz.presenca", transmitindo: false } }));
    const updated = await esperar(
      doHumano,
      (m) =>
        doHumano.indexOf(m) >= antes &&
        m.type === "peer-updated" &&
        m.peer?.id === `bot:${idDoBot}`,
    );
    assert.equal(updated.peer.screenSharing, false);
  });

  it("fora da voz, o anúncio é recusado", async () => {
    gateway.send(JSON.stringify({ op: 4, d: { tipo: "voz.sair" } }));
    await esperar(doBot, (m) => m.t === "voice.left");
    gateway.send(JSON.stringify({ op: 4, d: { tipo: "voz.presenca", transmitindo: true } }));
    const error = await esperar(doBot, (m) => m.t === "error" && m.d.codigo === "voz");
    assert.match(error.d.mensagem, /não está numa sala de voz/);
  });

  it("ao voltar para a voz, a presença recomeça em falso", async () => {
    const antes = doHumano.length;
    gateway.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "CINEMA" } }));
    await esperar(doBot, (m) => m.t === "voice.joined" && m.d.code === "CINEMA");
    const entrou = await esperar(
      doHumano,
      (m) =>
        doHumano.indexOf(m) >= antes &&
        m.type === "peer-joined" &&
        m.peer?.id === `bot:${idDoBot}`,
      5000,
      "peer-joined da volta",
    );
    assert.equal(entrou.peer.screenSharing, false, "entrar na voz reseta a presença");
  });
});
