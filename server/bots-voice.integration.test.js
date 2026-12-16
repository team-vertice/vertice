// Bot voice against the real server: the bot enters the room as another pair of the mesh, and
// the server only passes on the signaling. A raw "participant" does the role of the human
// client — the audio itself never passes through here.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
const folder = mkdtempSync(join(tmpdir(), "vertice-bots-voz-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
process.env.VERTICE_ADMIN_PORT = "0";
process.env.VERTICE_ADMIN_SENHA = "senha-do-painel-123";
const { startVerticeServer } = await import("./server.js");

let server;
let bot;
let gw;
let humano;
const doBot = [];
const doHumano = [];

function ligar(ws, caixa) {
  ws.on("message", (bruto) => caixa.push(JSON.parse(String(bruto))));
  return new Promise((r) => ws.once("open", r));
}

async function esperar(caixa, teste, ms = 4000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    const achada = [...caixa].reverse().find(teste);
    if (achada) return achada;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("the expected event did not arrive");
}

const doPainel = (path, opcoes = {}) =>
  fetch(`http://127.0.0.1:${server.painel.port}${path}`, {
    ...opcoes,
    headers: {
      Authorization: `Basic ${Buffer.from("admin:senha-do-painel-123").toString("base64")}`,
      ...(opcoes.headers ?? {}),
    },
  });

before(async () => {
  server = await startVerticeServer({ port: 0, chat: { dataDir: folder } });
  const criado = await (
    await doPainel("/api/bots", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Vertice-Admin": "1" },
      body: JSON.stringify({
        nome: "Locutor",
        canaisTexto: [{ code: "PATIO" }],
        canaisVoz: ["PATIO"],
        intents: ["MESSAGES"],
      }),
    })
  ).json();
  bot = criado.bot;
  const aberta = await (
    await fetch(`http://127.0.0.1:${server.port}/api/bots/session`, {
      method: "POST",
      headers: { Authorization: `Bot ${criado.token}` },
    })
  ).json();

  // The participant enters first: this way the bot receives the room with someone inside.
  humano = new WebSocket(`ws://127.0.0.1:${server.port}`);
  await ligar(humano, doHumano);
  // Handshake first and foremost: without it, the server won't even send `session`.
  humano.send(JSON.stringify({ type: "client", protocol: 2, version: "2.10.1" }));
  const session = await esperar(doHumano, (m) => m.type === "session");
  // Without a name, the server refuses to enter the room: here he is a visitor.
  humano.send(JSON.stringify({ type: "guest", guestName: "Convidado" }));
  await esperar(doHumano, (m) => m.type === "authenticated");
  humano.send(JSON.stringify({ type: "join-room", code: "PATIO" }));
  await esperar(doHumano, (m) => m.type === "room-joined");

  gw = new WebSocket(`ws://127.0.0.1:${server.port}/bots/gateway`);
  await ligar(gw, doBot);
  gw.send(JSON.stringify({ op: 2, d: { session: aberta.session, intents: ["MESSAGES"] } }));
  await esperar(doBot, (m) => m.t === "ready");
  humano.id = session.id;
});

after(async () => {
  gw?.terminate();
  humano?.terminate();
  await server.close();
  rmSync(folder, { recursive: true, force: true });
});

describe("bot voice", () => {
  it("enter the room and the list shows the participant who was already there", async () => {
    gw.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "patio" } }));
    const joined = await esperar(doBot, (m) => m.t === "voice.joined");
    assert.equal(joined.d.code, "PATIO");
    assert.equal(joined.d.name, "Pátio");
    // The id of the bot in the room is what resolves the bid dispute on both sides.
    assert.equal(joined.d.self, `bot:${bot.id}`);
    assert.partialDeepStrictEqual(joined.d.peers, [
      { id: humano.id, name: "Convidado", bot: false },
    ]);
  });

  it("anyone who was already in the room sees the bot enter marked as a bot", async () => {
    const notice = await esperar(
      doHumano,
      (m) => m.type === "peer-joined" && m.peer?.displayName === "Locutor",
    );
    assert.equal(notice.peer.bot, true);
    assert.equal(notice.peer.id, `bot:${bot.id}`);
    assert.equal(notice.peer.muted, false, "the bot publishes audio: it does not join muted");
  });

  it("signaling goes back and forth", async () => {
    gw.send(
      JSON.stringify({
        op: 4,
        d: {
          tipo: "voice.signal",
          para: humano.id,
          signal: { type: "offer", sdp: "v=0 oferta do bot" },
        },
      }),
    );
    const oferta = await esperar(doHumano, (m) => m.type === "signal");
    assert.equal(oferta.from, `bot:${bot.id}`);
    assert.equal(oferta.signal.sdp, "v=0 oferta do bot");

    humano.send(
      JSON.stringify({
        type: "signal",
        to: `bot:${bot.id}`,
        signal: { type: "answer", sdp: "v=0 resposta" },
      }),
    );
    const resposta = await esperar(doBot, (m) => m.t === "voice.signal");
    assert.equal(resposta.d.from, humano.id);
    assert.equal(resposta.d.signal.sdp, "v=0 resposta");
  });

  it("signaling to those who are not in the room becomes an error, without dropping anything", async () => {
    gw.send(
      JSON.stringify({
        op: 4,
        d: { tipo: "voice.signal", para: "ninguem", signal: { type: "offer" } },
      }),
    );
    const error = await esperar(doBot, (m) => m.t === "error");
    assert.equal(error.d.code, "voz");
    gw.send(JSON.stringify({ op: 1, d: null }));
    assert.ok(await esperar(doBot, (m) => m.op === 11));
  });

  it("voice channel outside the panel is refused", async () => {
    gw.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "VARANDA" } }));
    const error = await esperar(doBot, (m) => m.t === "error" && m.d.code === "canal");
    assert.match(error.d.message, /VARANDA/);
  });

  it("the bot appears in the list of people in the room, with the badge", async () => {
    humano.send(JSON.stringify({ type: "room:people", code: "PATIO" }));
    const list = await esperar(
      doHumano,
      (m) => m.type === "room:people" && m.code === "PATIO",
    );
    const locutor = list.people.find((p) => p.userName === "locutor");
    assert.ok(locutor, "o bot precisa aparecer na lista");
    assert.equal(locutor.bot, true);
    assert.equal(locutor.online, true);
  });

  it("the bot also appears in the server-wide people list", async () => {
    humano.send(JSON.stringify({ type: "server:people" }));
    const list = await esperar(
      doHumano,
      (m) => m.type === "room:people" && m.code === "",
    );
    const locutor = list.people.find((p) => p.userName === "locutor");
    assert.ok(locutor, "o bot precisa aparecer na lista do servidor");
    assert.equal(locutor.bot, true);
    assert.equal(locutor.online, true);
  });

  it("the owner can drag the bot to another voice room", async () => {
    // The bot token only accepts channels chosen in the panel; add the second one.
    const updated = await doPainel(`/api/bots/${bot.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "X-Vertice-Admin": "1" },
      body: JSON.stringify({ canaisVoz: ["PATIO", "SALA2"] }),
    });
    assert.equal(updated.status, 200);

    const doDono = [];
    const dono = new WebSocket(`ws://127.0.0.1:${server.port}`);
    await ligar(dono, doDono);
    dono.send(JSON.stringify({ type: "client", protocol: 2, version: "2.10.1" }));
    await esperar(doDono, (m) => m.type === "session");
    dono.send(
      JSON.stringify({
        type: "register",
        username: "dono-bot",
        password: "senha-boa-123",
      }),
    );
    await esperar(doDono, (m) => m.type === "authenticated");
    dono.send(JSON.stringify({ type: "create-room", code: "SALA2" }));
    await esperar(doDono, (m) => m.type === "room-created" && m.code === "SALA2");

    dono.send(
      JSON.stringify({
        type: "move:member",
        to: `bot:${bot.id}`,
        room: "SALA2",
      }),
    );
    const joined = await esperar(
      doBot,
      (m) => m.t === "voice.joined" && m.d.code === "SALA2",
    );
    assert.equal(joined.d.self, `bot:${bot.id}`);
    const confirmation = await esperar(
      doDono,
      (m) => m.type === "member:moved" && m.id === `bot:${bot.id}`,
    );
    assert.equal(confirmation.room, "SALA2");

    // Put it back so the next test can leave PATIO.
    dono.send(
      JSON.stringify({
        type: "move:member",
        to: `bot:${bot.id}`,
        room: "PATIO",
      }),
    );
    await esperar(
      doBot,
      (m) => m.t === "voice.joined" && m.d.code === "PATIO",
    );
    dono.close();
  });

  it("leaving voice notifies whoever stayed", async () => {
    gw.send(JSON.stringify({ op: 4, d: { tipo: "voz.sair" } }));
    const left = await esperar(doBot, (m) => m.t === "voice.left");
    assert.equal(left.d.code, "PATIO");
    assert.equal(left.d.reason, "requested");
    const notice = await esperar(
      doHumano,
      (m) => m.type === "peer-left" && m.id === `bot:${bot.id}`,
    );
    assert.equal(notice.id, `bot:${bot.id}`);
  });

  it("dropping the gateway also frees up the slot", async () => {
    const entradas = doBot.filter((x) => x.t === "voice.joined").length;
    gw.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "PATIO" } }));
    await esperar(
      doBot,
      (m) =>
        m.t === "voice.joined" &&
        doBot.filter((x) => x.t === "voice.joined").length === entradas + 1,
    );
    await esperar(doHumano, (m) => m.type === "peer-joined" && m.peer?.id === `bot:${bot.id}`);
    gw.close();
    const notice = await esperar(
      doHumano,
      (m) => m.type === "peer-left" && m.id === `bot:${bot.id}`,
      5000,
    );
    assert.equal(notice.id, `bot:${bot.id}`);
  });
});
