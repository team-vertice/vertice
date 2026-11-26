// Buttons on the bot card: it announces the array at `identify`, the server delivers on
// `peer.botoes`, and the click of whoever is in the room becomes `interaction.created` in the
// bot program.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
const folder = mkdtempSync(join(tmpdir(), "vertice-bots-botoes-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
process.env.VERTICE_ADMIN_PORT = "0";
process.env.VERTICE_ADMIN_SENHA = "senha-do-painel-123";
const { startVerticeServer } = await import("./server.js");

const SVG = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
const BOTOES = [
  { action: "tocar", Icone: SVG, actionText: "Tocar", styles: "background:#1f2937;color:#c7f277" },
  {
    texto: "exemplo de texto interativo [abrir] e mais [fechar]",
    actions: {
      abrir: { action: "pedir", Icone: SVG, actionText: "Pedir" },
      fechar: { action: "encerrar", actionText: "Encerrar" },
    },
  },
  { action: "sem-nada" },
];

let server;
let humano;
let gateway;
let criado;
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
const clicar = (action, room = "VOZ1", bot = idDoBot) =>
  send({ type: "bot:acao", bot, sala: room, action });

const doPainel = (path, opcoes = {}) =>
  fetch(`http://127.0.0.1:${server.painel.port}${path}`, {
    ...opcoes,
    headers: {
      Authorization: `Basic ${Buffer.from("admin:senha-do-painel-123").toString("base64")}`,
      ...(opcoes.headers ?? {}),
    },
  });

const criarSala = async (code) => {
  send({ type: "create-room", code, name: code, kind: "voz" });
  await esperar(doHumano, (m) => m.type === "room-created" && m.code === code);
};

before(async () => {
  server = await startVerticeServer({ port: 0, chat: { dataDir: folder } });

  humano = new WebSocket(`ws://127.0.0.1:${server.port}`);
  humano.on("message", (bruto) => doHumano.push(JSON.parse(String(bruto))));
  await new Promise((r) => humano.once("open", r));
  send({ type: "cliente", protocolo: 1, versao: "teste" });
  await esperar(doHumano, (m) => m.type === "session");
  send({ type: "register", username: "maicon", password: "senha-boa-123" });
  await esperar(doHumano, (m) => m.type === "authenticated");

  await criarSala("VOZ1");
  await criarSala("VOZ2");

  criado = await (
    await doPainel("/api/bots", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Vertice-Admin": "1" },
      body: JSON.stringify({
        nome: "Bot dos Botões",
        canaisTexto: [],
        canaisVoz: ["VOZ1"],
        intents: ["MESSAGES"],
      }),
    })
  ).json();
  idDoBot = criado.bot.id;

  const session = (
    await (
      await fetch(`http://127.0.0.1:${server.port}/api/bots/session`, {
        method: "POST",
        headers: { Authorization: `Bot ${criado.token}` },
      })
    ).json()
  ).sessao;
  gateway = new WebSocket(`ws://127.0.0.1:${server.port}/bots/gateway`);
  gateway.on("message", (bruto) => doBot.push(JSON.parse(String(bruto))));
  await new Promise((r) => gateway.once("open", r));
  gateway.send(
    JSON.stringify({ op: 2, d: { sessao: session, intents: ["MESSAGES"], botoes: BOTOES } }),
  );
  const pronto = await esperar(doBot, (m) => m.t === "ready");
  assert.equal(pronto.d.botoes.length, 2, "an item without icon or text is discarded");

  // O dono entra na VOZ1 para ver o card do bot.
  send({ type: "join-room", code: "VOZ1" });
  await esperar(doHumano, (m) => m.type === "room-joined" && m.room?.code === "VOZ1");
  gateway.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "VOZ1" } }));
  await esperar(doBot, (m) => m.t === "voice.joined");
});

after(async () => {
  gateway?.terminate();
  humano?.terminate();
  await server.close();
  rmSync(folder, { recursive: true, force: true });
});

describe("buttons on the bot card", () => {
  it("the bot card arrives with the buttons on the peer", async () => {
    const joined = await esperar(
      doHumano,
      (m) => m.type === "peer-joined" && m.peer?.id === `bot:${idDoBot}`,
    );
    assert.equal(joined.peer.bot, true);
    assert.equal(joined.peer.botoes[0].action, "tocar");
    assert.ok(joined.peer.botoes[1].texto, "the second item is the text one");
    const play = joined.peer.botoes.find((b) => b.action === "tocar");
    assert.equal(play.actionText, "Tocar");
    assert.match(play.Icone, /^<svg/);
    assert.deepEqual(play.styles, { background: "#1f2937", color: "#c7f277" });
    const text = joined.peer.botoes.find((b) => b.texto);
    assert.equal(text.texto, "exemplo de texto interativo [abrir] e mais [fechar]");
    assert.deepEqual(Object.keys(text.actions), ["abrir", "fechar"]);
    assert.equal(text.actions.abrir.action, "pedir");
    assert.match(text.actions.abrir.Icone, /^<svg/);
    assert.equal(text.actions.fechar.actionText, "Encerrar");
  });

  it("the click arrives at the bot as interaction.created", async () => {
    clicar("tocar");
    const event = await esperar(
      doBot,
      (m) => m.t === "interaction.created" && m.d.action === "tocar",
      5000,
      "a interação no bot",
    );
    assert.equal(event.d.sala, "VOZ1");
    assert.equal(event.d.autor, "maicon");
    assert.equal(event.d.actionText, "Tocar");
    assert.equal(event.d.texto, null);
    assert.partialDeepStrictEqual(event.d.autorVoz, { code: "VOZ1", nome: "VOZ1" });
    assert.match(event.d.id, /^int_/);

    const resultado = await esperar(
      doHumano,
      (m) => m.type === "bot:acao:resultado" && m.action === "tocar",
    );
    assert.equal(resultado.ok, true);
  });

  it("the text item action arrives with the card text", async () => {
    clicar("pedir");
    const event = await esperar(
      doBot,
      (m) => m.t === "interaction.created" && m.d.action === "pedir",
    );
    assert.equal(event.d.actionText, "Pedir");
    assert.equal(
      event.d.texto,
      "exemplo de texto interativo [abrir] e mais [fechar]",
      "o bot recebe o texto do card, para saber de onde veio o clique",
    );

    // The other key in the same text also works (each has its own action).
    clicar("encerrar");
    const other = await esperar(
      doBot,
      (m) => m.t === "interaction.created" && m.d.action === "encerrar",
    );
    assert.equal(other.d.actionText, "Encerrar");
  });

  it("an action the bot did not announce is refused, with no event", async () => {
    const before = doBot.filter((m) => m.t === "interaction.created").length;
    clicar("nao-existe");
    const resultado = await esperar(
      doHumano,
      (m) => m.type === "bot:acao:resultado" && m.action === "nao-existe",
    );
    assert.equal(resultado.ok, false);
    assert.match(resultado.erro, /não tem esse botão/);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(doBot.filter((m) => m.t === "interaction.created").length, before);
  });

  it("someone not in the bot's room cannot click", async () => {
    send({ type: "join-room", code: "VOZ2" });
    await esperar(doHumano, (m) => m.type === "room-joined" && m.room?.code === "VOZ2");
    clicar("tocar", "VOZ2");
    const resultado = await esperar(
      doHumano,
      (m) => m.type === "bot:acao:resultado" && m.sala === "VOZ2",
    );
    assert.equal(resultado.ok, false);
    assert.match(resultado.erro, /não está nesta sala/);

    // And clicking "in the bot room" while in another is also not valid.
    const antesDoClique = doHumano.length;
    clicar("tocar", "VOZ1");
    const other = await esperar(
      doHumano,
      (m) =>
        doHumano.indexOf(m) >= antesDoClique &&
        m.type === "bot:acao:resultado" &&
        m.sala === "VOZ1" &&
        m.action === "tocar",
    );
    assert.equal(other.ok, false);
    assert.match(other.erro, /não está nesta sala/);
  });

  it("replacing the buttons through op 4 notifies the room immediately", async () => {
    // The `peer-updated` is from the bot room: anyone who is outside does not receive it.
    send({ type: "join-room", code: "VOZ1" });
    await esperar(doHumano, (m) => m.type === "room-joined" && m.room?.code === "VOZ1");
    const before = doHumano.length;
    const body = "texto longo do popup ".repeat(200); // ~4000 caracteres
    gateway.send(
      JSON.stringify({
        op: 4,
        d: {
          tipo: "botoes",
          botoes: [
            { action: "pular", Icone: SVG, actionText: "Pular" },
            {
              texto: `[abrir] ${body} fim`,
              actions: { abrir: { action: "detalhar", actionText: "Detalhar" } },
            },
          ],
        },
      }),
    );
    const updated = await esperar(
      doHumano,
      (m) =>
        doHumano.indexOf(m) >= before &&
        m.type === "peer-updated" &&
        m.peer?.id === `bot:${idDoBot}`,
      5000,
      "peer-updated com os botões novos",
    );
    assert.deepEqual(
      updated.peer.botoes.map((b) => b.action ?? "texto"),
      ["pular", "texto"],
    );
    const textoLongo = updated.peer.botoes[1].texto;
    assert.ok(textoLongo.endsWith("fim"), "o texto longo chega inteiro");
    assert.ok(textoLongo.length > 4000, `chegou com ${textoLongo.length} caracteres`);
  });

  it("clicks in sequence above the ceiling are refused", async () => {
    // 30 per minute: those in the other checks have already spent some.
    for (let i = 0; i < 40; i += 1) clicar("pular");
    const resultado = await esperar(
      doHumano,
      (m) => m.type === "bot:acao:resultado" && /Calma/.test(m.erro ?? ""),
      5000,
      "the click ceiling",
    );
    assert.equal(resultado.ok, false);
  });

});
