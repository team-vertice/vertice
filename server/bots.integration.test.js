// The end-to-end bot path, with a real server: the Owner creates the bot
// on the panel, the bot program discovers itself, exchanges the token per session and calls the
// API. It also proves that `/api/bots` does not fall into the index of SPA and that action without the
// panel header is declined (CSRF).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
delete process.env.VERTICE_CHAT_S3_ENDPOINT;
delete process.env.GOOGLE_CLIENT_ID;
delete process.env.VERTICE_CONVIDADOS;
delete process.env.VERTICE_DONO;
const folder = mkdtempSync(join(tmpdir(), "vertice-bots-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
process.env.VERTICE_ADMIN_PORT = "0";
process.env.VERTICE_ADMIN_SENHA = "senha-do-painel-123";
const { startVerticeServer } = await import("./server.js");

let server;
let panel;
const doPainel = (path, opcoes = {}) =>
  fetch(`http://127.0.0.1:${panel.port}${path}`, {
    ...opcoes,
    headers: {
      // Basic from the panel (user `admin`).
      Authorization: `Basic ${Buffer.from("admin:senha-do-painel-123").toString("base64")}`,
      ...(opcoes.headers ?? {}),
    },
  });
const criarNoPainel = (body, cabecalhos = {}) =>
  doPainel("/api/bots", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Vertice-Admin": "1",
      ...cabecalhos,
    },
    body: JSON.stringify(body),
  });

before(async () => {
  server = await startVerticeServer({ port: 0, chat: { dataDir: folder } });
  panel = server.painel;
});

after(async () => {
  await server.close();
  delete process.env.VERTICE_AUTH;
  delete process.env.VERTICE_JWT_SEGREDO;
  delete process.env.VERTICE_ADMIN_PORT;
  delete process.env.VERTICE_ADMIN_SENHA;
  rmSync(folder, { recursive: true, force: true });
});

describe("panel: bot registration", () => {
  it("list bots and rooms for the form", async () => {
    const resposta = await doPainel("/api/bots");
    assert.equal(resposta.status, 200);
    const body = await resposta.json();
    assert.deepEqual(body.bots, []);
    const vozes = body.salas
      .filter((room) => room.tipo === "voz")
      .map((room) => room.code);
    assert.ok(vozes.includes("PATIO"));
  });

  it("creates and returns token once", async () => {
    const resposta = await criarNoPainel({
      nome: "Música",
      exibicao: "Música",
      canaisTexto: [{ code: "MURAL", prefixo: "!" }],
      canaisVoz: ["PATIO"],
      intents: ["MESSAGES", "ROOMS"],
    });
    assert.equal(resposta.status, 201);
    const { bot, token } = await resposta.json();
    assert.match(token, /^vtb_/);
    assert.equal(bot.usuario, "musica");
    // The list does not repeat the token.
    const list = await (await doPainel("/api/bots")).json();
    assert.equal(JSON.stringify(list).includes(token), false);
  });

  it("refuses creation without panel header (CSRF)", async () => {
    const resposta = await criarNoPainel(
      { nome: "Outro" },
      { "X-Vertice-Admin": "" },
    );
    assert.equal(resposta.status, 403);
    await resposta.text();
  });

  it("refuses to create bot with another bot's login", async () => {
    const resposta = await criarNoPainel({ nome: "Música" });
    assert.equal(resposta.status, 409);
    await resposta.text();
  });

describe("bots api", () => {
  let token;

  before(async () => {
    const [bot] = (await (await doPainel("/api/bots")).json()).bots;
    const girado = await doPainel(`/api/bots/${bot.id}/token`, {
      method: "POST",
      headers: { "X-Vertice-Admin": "1" },
    });
    token = (await girado.json()).token;
  });

  it("without token it is 401, with JSON error", async () => {
    const resposta = await fetch(
      `http://127.0.0.1:${server.port}/api/bots/gateway`,
    );
    assert.equal(resposta.status, 401);
    assert.match((await resposta.json()).error, /Authorization/);
  });

  it("discovery delivers contract, gateway, channels and limits", async () => {
    const resposta = await fetch(
      `http://127.0.0.1:${server.port}/api/bots/gateway`,
      { headers: { Authorization: `Bot ${token}` } },
    );
    assert.equal(resposta.status, 200);
    const body = await resposta.json();
    assert.equal(body.contract, "2026-11");
    assert.equal(body.bot.username, "musica");
    assert.equal(
      body.gateway.url,
      `ws://127.0.0.1:${server.port}/bots/gateway`,
    );
    assert.equal(body.gateway.heartbeatMs, 30_000);
    // The room actually exists: the name comes from the server, not the code.
    assert.partialDeepStrictEqual(body.channels.voice, [{ code: "PATIO", name: "Pátio" }]);
    assert.partialDeepStrictEqual(body.channels.text, [
      {
        code: "MURAL",
        name: "MURAL",
        listen: true,
        speak: true,
        prefix: "!",
      },
    ]);
    assert.deepEqual(body.intents, ["MESSAGES", "ROOMS"]);
    assert.ok(Array.isArray(body.iceServers));
    assert.equal(body.limits.sessionSeconds, 900);
  });

  it("the token becomes a session, and the session opens at API", async () => {
    const resposta = await fetch(
      `http://127.0.0.1:${server.port}/api/bots/session`,
      { method: "POST", headers: { Authorization: `Bot ${token}` } },
    );
    assert.equal(resposta.status, 200);
    const { session: gatewaySession, expiresAt, gateway } = await resposta.json();
    assert.ok(expiresAt > Date.now());
    assert.equal(gateway.version, 1);
    const eu = await fetch(`http://127.0.0.1:${server.port}/api/bots/me`, {
      headers: { Authorization: `Bearer ${gatewaySession}` },
    });
    assert.equal(eu.status, 200);
    const body = await eu.json();
    assert.equal(body.configuracao.username, "musica");
    assert.partialDeepStrictEqual(body.limits, {
      messagesPerMinute: 30,
      identifyPerMinute: 1,
      sessionSeconds: 900,
    });
  });

  it("session is not used to open another session", async () => {
    const resposta = await fetch(
      `http://127.0.0.1:${server.port}/api/bots/session`,
      { method: "POST", headers: { Authorization: "Bearer nao-e-sessao" } },
    );
    assert.equal(resposta.status, 401);
  });

  it("documentation is not served on the main server", async () => {
    // She lives in the panel door; here the prefix is ​​the API of the bot.
    for (const path of ["/api/bots/docs", "/api/bots/openapi.json", "/api/bots/asyncapi.json"]) {
      const resposta = await fetch(`http://127.0.0.1:${server.port}${path}`, {
        headers: { Authorization: `Bot ${token}` },
      });
      assert.equal(resposta.status, 404, path);
      assert.match(resposta.headers.get("content-type"), /application\/json/);
    }
  });

  it("unknown path in /api/bots is 404 JSON, never the index", async () => {
    const resposta = await fetch(
      `http://127.0.0.1:${server.port}/api/bots/nao-existe`,
      { headers: { Authorization: `Bot ${token}` } },
    );
    assert.equal(resposta.status, 404);
    assert.equal(
      resposta.headers.get("content-type"),
      "application/json; charset=utf-8",
    );
  });
});

describe("gateway", () => {
  let bot;
  let session;
  let ws;
  const received = [];

  const open = () =>
    new Promise((resolver, rejeitar) => {
      const connection = new WebSocket(`ws://127.0.0.1:${server.port}/bots/gateway`);
      connection.on("message", (bruto) => received.push(JSON.parse(String(bruto))));
      connection.once("open", () => resolver(connection));
      connection.once("error", rejeitar);
    });

  const esperar = async (teste, ms = 4000) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const achada = [...received].reverse().find(teste);
      if (achada) return achada;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("the expected event did not arrive");
  };

  before(async () => {
    const criado = await (
      await criarNoPainel({
        nome: "Rádio",
        canaisTexto: [{ code: "PATIO" }],
        intents: ["MESSAGES"],
      })
    ).json();
    bot = criado.bot;
    session = await (
      await fetch(`http://127.0.0.1:${server.port}/api/bots/session`, {
        method: "POST",
        headers: { Authorization: `Bot ${criado.token}` },
      })
    ).json();
    ws = await open();
  });

  after(() => ws?.terminate());

  it("opens with hello, identifies with the session and receives ready", async () => {
    const hello = await esperar((m) => m.op === 10);
    assert.equal(hello.d.heartbeatMs, 30_000);
    ws.send(
      JSON.stringify({ op: 2, d: { session: session.session, intents: ["MESSAGES"] } }),
    );
    const ready = await esperar((m) => m.t === "ready");
    assert.equal(ready.d.bot.id, bot.id);
    assert.deepEqual(ready.d.listening, ["PATIO"]);
    assert.deepEqual(ready.d.intents, ["MESSAGES"]);
    assert.equal(ready.d.session, session.session);
    assert.ok(ready.s >= 1);
  });

  it("the heartbeat is answered with 11", async () => {
    ws.send(JSON.stringify({ op: 1, d: null }));
    const ack = await esperar((m) => m.op === 11);
    assert.equal(ack.d, null);
  });

  it("message in a released channel arrives as message.created, with autorBot", async () => {
    ws.send(
      JSON.stringify({ op: 4, d: { kind: "message", code: "patio", text: "oi do bot" } }),
    );
    const event = await esperar(
      (m) => m.t === "message.created" && m.d.text === "oi do bot",
    );
    assert.equal(event.d.room, "PATIO");
    assert.equal(event.d.authorIsBot, true);
    assert.equal(event.d.authorId, bot.id);
  });

  it("the channel history shows the bot message with the badge", async () => {
    const resposta = await fetch(
      `http://127.0.0.1:${server.port}/api/bots/channels/PATIO/messages`,
      { headers: { Authorization: `Bearer ${session.session}` } },
    );
    assert.equal(resposta.status, 200);
    const body = await resposta.json();
    assert.equal(body.room, "PATIO");
    const minha = body.messages.find((m) => m.text === "oi do bot");
    assert.equal(minha.authorIsBot, true);
  });

  it("channel out of scope is refused without dropping the connection", async () => {
    ws.send(
      JSON.stringify({ op: 4, d: { kind: "message", code: "VARANDA", text: "x" } }),
    );
    const error = await esperar((m) => m.t === "error");
    assert.equal(error.d.code, "canal");
    ws.send(JSON.stringify({ op: 1, d: null }));
    assert.ok(await esperar((m) => m.op === 11));
  });

  it("invalid session closes with 4002", async () => {
    const other = await open();
    const fechada = new Promise((r) => other.once("close", (codigo) => r(codigo)));
    other.send(JSON.stringify({ op: 2, d: { session: "nao-e-sessao" } }));
    assert.equal(await fechada, 4002);
  });

  it("intent that the bot doesn't have closes with 4003", async () => {
    const other = await open();
    const fechada = new Promise((r) => other.once("close", (codigo) => r(codigo)));
    other.send(
      JSON.stringify({ op: 2, d: { session: session.session, intents: ["MEMBERS"] } }),
    );
    assert.equal(await fechada, 4003);
  });

  it("rotating the token drops the open connection (4009)", async () => {
    const fechada = new Promise((r) => ws.once("close", (codigo) => r(codigo)));
    await doPainel(`/api/bots/${bot.id}/token`, {
      method: "POST",
      headers: { "X-Vertice-Admin": "1" },
    });
    assert.equal(await fechada, 4009);
  });
});

describe("voice message", () => {
  let bot;
  let token;
  let session;

  // WAV PCM 16-bit mono with 0.1 s silence: the header is what matters.
  const wav = (() => {
    const amostras = 4800;
    const bytes = Buffer.alloc(44 + amostras * 2);
    bytes.write("RIFF", 0);
    bytes.writeUInt32LE(36 + amostras * 2, 4);
    bytes.write("WAVE", 8);
    bytes.write("fmt ", 12);
    bytes.writeUInt32LE(16, 16);
    bytes.writeUInt16LE(1, 20);
    bytes.writeUInt16LE(1, 22);
    bytes.writeUInt32LE(48_000, 24);
    bytes.writeUInt32LE(96_000, 28);
    bytes.writeUInt16LE(2, 32);
    bytes.writeUInt16LE(16, 34);
    bytes.write("data", 36);
    bytes.writeUInt32LE(amostras * 2, 40);
    return bytes;
  })();

  before(async () => {
    const criado = await (
      await criarNoPainel({
        nome: "Recado",
        canaisTexto: [{ code: "PATIO" }, { code: "ESTUDIO", falar: false }],
        intents: ["MESSAGES"],
      })
    ).json();
    bot = criado.bot;
    token = criado.token;
    session = (
      await (
        await fetch(`http://127.0.0.1:${server.port}/api/bots/session`, {
          method: "POST",
          headers: { Authorization: `Bot ${token}` },
        })
      ).json()
    ).session;
  });

  const send = (canal, body, cabecalhos = {}) =>
    fetch(`http://127.0.0.1:${server.port}/api/bots/channels/${canal}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session}`,
        "Content-Type": "audio/wav",
        "X-Vertice-Name": "recado.wav",
        "X-Vertice-Kind": "voice",
        ...cabecalhos,
      },
      body: body,
    });

  it("send audio as a voice message, with the right file and type", async () => {
    const resposta = await send("PATIO", wav);
    assert.equal(resposta.status, 201, await resposta.clone().text());
    const { message } = await resposta.json();
    assert.equal(message.kind, "voice");
    assert.equal(message.room, "PATIO");
    assert.equal(message.authorIsBot, true);
    assert.equal(message.attachment.name, "recado.wav");
    assert.equal(message.attachment.mime, "audio/wav");
    assert.equal(message.attachment.size, wav.length);
    assert.match(message.attachment.url, /^\/chat\/arquivos\//);
  });

  it("history delivers a playable voice message", async () => {
    const resposta = await fetch(
      `http://127.0.0.1:${server.port}/api/bots/channels/PATIO/messages`,
      { headers: { Authorization: `Bearer ${session}` } },
    );
    assert.equal(resposta.status, 200);
    const body = await resposta.json();
    const recado = body.messages.find((m) => m.kind === "voice");
    assert.ok(recado, "the voice message must be in the history");

    // The signed URL is what the client uses in <audio>: it downloads the same bytes.
    const baixado = await fetch(
      `http://127.0.0.1:${server.port}${recado.attachment.url}`,
    );
    assert.equal(baixado.status, 200);
    assert.equal(baixado.headers.get("content-type"), "audio/wav");
    const bytes = Buffer.from(await baixado.arrayBuffer());
    assert.equal(bytes.length, wav.length);
    assert.equal(bytes.subarray(0, 4).toString(), "RIFF");
  });

  it("channel without `falar` refuses audio before recording", async () => {
    const resposta = await send("ESTUDIO", wav);
    assert.equal(resposta.status, 403);
    const body = await resposta.json();
    assert.match(body.error, /ESTUDIO/);
  });

  it("different type of voice enters as common file", async () => {
    const resposta = await send("PATIO", wav, {
      "X-Vertice-Kind": "file",
      "X-Vertice-Name": "tom.wav",
    });
    assert.equal(resposta.status, 201);
    const { message } = await resposta.json();
    assert.equal(message.kind, "file");
    assert.equal(message.attachment.name, "tom.wav");
  });

  it("without token it doesn't record anything", async () => {
    const resposta = await fetch(
      `http://127.0.0.1:${server.port}/api/bots/channels/PATIO/messages`,
      { method: "POST", headers: { "Content-Type": "audio/wav" }, body: wav },
    );
    assert.equal(resposta.status, 401);
  });
});

describe("mention of the bot", () => {
  const received = [];
  let sino;
  let notice;
  let ws;

  const esperar = async (teste, ms = 4000) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const achada = [...received].reverse().find(teste);
      if (achada) return achada;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("the expected event did not arrive");
  };

  const publicar = (token, text) =>
    fetch(`http://127.0.0.1:${server.port}/api/bots/channels/PATIO/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bot ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ content: text }),
    });

  before(async () => {
    // A channel bot with a prefix (only commands) and one that says everything.
    sino = await (
      await criarNoPainel({
        nome: "Sino",
        canaisTexto: [{ code: "PATIO", prefixo: "!" }],
        intents: ["MESSAGES"],
      })
    ).json();
    notice = await (
      await criarNoPainel({
        nome: "Aviso",
        canaisTexto: [{ code: "PATIO" }],
        intents: ["MESSAGES"],
      })
    ).json();

    const session = (
      await (
        await fetch(`http://127.0.0.1:${server.port}/api/bots/session`, {
          method: "POST",
          headers: { Authorization: `Bot ${sino.token}` },
        })
      ).json()
    ).session;

    ws = new WebSocket(`ws://127.0.0.1:${server.port}/bots/gateway`);
    ws.on("message", (bruto) => received.push(JSON.parse(String(bruto))));
    await new Promise((r) => ws.once("open", r));
    ws.send(JSON.stringify({ op: 2, d: { session, intents: ["MESSAGES"] } }));
    const pronto = await esperar((m) => m.t === "ready");
    // Without subscribing to the channel, none of the tests below would have anything to look forward to.
    assert.deepEqual(pronto.d.listening, ["PATIO"]);
  });

  after(() => ws?.terminate());

  it("`@sino` crosses the channel prefix", async () => {
    assert.equal((await publicar(notice.token, "oi @sino, tudo bem?")).status, 201);
    const chamado = await esperar((m) => m.t === "mention");
    assert.equal(chamado.d.room, "PATIO");
    assert.equal(chamado.d.author, "Aviso");
    assert.equal(chamado.d.authorIsBot, true);
    assert.equal(chamado.d.text, "oi @sino, tudo bem?");
    // Without the prefix, it doesn't come as a regular message: just the mention notice.
    assert.equal(
      received.filter((m) => m.t === "message.created").length,
      0,
      "a channel with a prefix does not deliver a message without it",
    );
  });

  it("message with prefix keeps coming as message.created", async () => {
    assert.equal((await publicar(notice.token, "!ping")).status, 201);
    const event = await esperar((m) => m.t === "message.created");
    assert.equal(event.d.text, "!ping");
  });

  it("prefix with mention delivers both events", async () => {
    assert.equal((await publicar(notice.token, "!ping @sino")).status, 201);
    const event = await esperar(
      (m) => m.t === "message.created" && m.d.text === "!ping @sino",
    );
    assert.ok(event);
    const chamado = await esperar(
      (m) => m.t === "mention" && m.d.text === "!ping @sino",
    );
    assert.equal(chamado.d.id, event.d.id, "it is the same message, two events");
  });

  it("the bot does not badge itself", async () => {
    const before = received.filter((m) => m.t === "mention").length;
    assert.equal((await publicar(sino.token, "aqui é o @sino")).status, 201);
    // A subsequent event ensures that the queue has moved to the end of what was sent.
    assert.equal((await publicar(sino.token, "!depois")).status, 201);
    await esperar((m) => m.t === "message.created" && m.d.text === "!depois");
    assert.equal(received.filter((m) => m.t === "mention").length, before);
  });
});

describe("webhook", () => {
  let bot;
  let token;
  let secret;
  let path;

  const postar = (body, { url = path, cabecalhos = {} } = {}) =>
    fetch(`http://127.0.0.1:${server.port}${url}?canal=PATIO`, {
      method: "POST",
      headers: { "Content-Type": "text/plain", ...cabecalhos },
      body: body,
    });

  before(async () => {
    const criado = await (
      await criarNoPainel({
        nome: "Gancho",
        canaisTexto: [{ code: "PATIO" }, { code: "ESTUDIO", falar: false }],
        intents: ["MESSAGES"],
      })
    ).json();
    bot = criado.bot;
    token = criado.token;
  });

  it("panel creates the secret and returns the path once", async () => {
    const resposta = await doPainel(`/api/bots/${bot.id}/webhook`, {
      method: "POST",
      headers: { "X-Vertice-Admin": "1" },
    });
    assert.equal(resposta.status, 200);
    const body = await resposta.json();
    assert.match(body.segredo, /^vtw_/);
    assert.equal(body.caminho, `/api/bots/webhook/${body.segredo}`);
    assert.equal(body.bot.webhook, true);
    // The secret does not return to the list: it only “exists”.
    const list = await (await doPainel("/api/bots")).json();
    assert.equal(JSON.stringify(list).includes(body.segredo), false);
    secret = body.segredo;
    path = body.caminho;
  });

  it("a POST with the secret publishes like the bot", async () => {
    const resposta = await postar("vindo de fora");
    assert.equal(resposta.status, 201, await resposta.clone().text());
    const { message } = await resposta.json();
    assert.equal(message.text, "vindo de fora");
    assert.equal(message.authorIsBot, true);
    assert.equal(message.authorId, bot.id);
    assert.equal(message.room, "PATIO");
  });

  it("JSON also works, for those who prefer", async () => {
    const resposta = await postar(JSON.stringify({ content: "via json" }), {
      cabecalhos: { "Content-Type": "application/json" },
    });
    assert.equal(resposta.status, 201);
    assert.equal( (await resposta.json()).message.text, "via json");
  });

  it("wrong secret is refused", async () => {
    const resposta = await postar("oi", {
      url: "/api/bots/webhook/vtw_nao-e-este-segredo-de-ninguem",
    });
    assert.equal(resposta.status, 401);
    assert.match((await resposta.json()).error, /Webhook/);
  });

  it("channel without `falar` is refused", async () => {
    const resposta = await fetch(
      `http://127.0.0.1:${server.port}${path}?canal=ESTUDIO`,
      { method: "POST", body: "oi" },
    );
    assert.equal(resposta.status, 403);
    assert.match((await resposta.json()).error, /ESTUDIO/);
  });

  it("no channel means validation error", async () => {
    const resposta = await fetch(`http://127.0.0.1:${server.port}${path}`, {
      method: "POST",
      body: "oi",
    });
    assert.equal(resposta.status, 400);
  });

  it("disabling the bot drops the webhook; activating and rotating does not return it", async () => {
    await doPainel(`/api/bots/${bot.id}/desativar`, {
      method: "POST",
      headers: { "X-Vertice-Admin": "1" },
    });
    assert.equal((await postar("oi")).status, 401);
    await doPainel(`/api/bots/${bot.id}/ativar`, {
      method: "POST",
      headers: { "X-Vertice-Admin": "1" },
    });
    // The secret remains the same: what crashed was the bot, not the webhook.
    assert.equal((await postar("voltou")).status, 201);
    // Rotating the gateway token does not affect the webhook (separate credentials).
    await doPainel(`/api/bots/${bot.id}/token`, {
      method: "POST",
      headers: { "X-Vertice-Admin": "1" },
    });
    assert.equal((await postar("e agora")).status, 201);
  });

  it("removing the webhook invalidates the secret", async () => {
    const resposta = await doPainel(`/api/bots/${bot.id}/webhook`, {
      method: "DELETE",
      headers: { "X-Vertice-Admin": "1" },
    });
    assert.equal(resposta.status, 200);
    assert.equal((await resposta.json()).bot.webhook, false);
    assert.equal((await postar("oi")).status, 401);
  });

  it("gateway token does not serve as a webhook", async () => {
    const resposta = await postar("oi", { url: `/api/bots/webhook/${token}` });
    assert.equal(resposta.status, 401);
  });
});

describe("commands in autocomplete", () => {
  let bot;
  let humano;
  let ws;
  const doHumano = [];

  const esperar = async (teste, ms = 4000) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const achada = [...doHumano].reverse().find(teste);
      if (achada) return achada;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("the expected response did not arrive");
  };

  const pedir = async (canal) => {
    const before = doHumano.length;
    humano.send(JSON.stringify({ type: "room:commands", code: canal }));
    return esperar((m, indice) => doHumano.indexOf(m) >= before && m.type === "room:commands");
  };

  before(async () => {
    const criado = await (
      await criarNoPainel({
        nome: "Painel",
        canaisTexto: [
          { code: "PATIO", prefixo: "!" },
          { code: "ESTUDIO", falar: false },
        ],
        intents: ["MESSAGES"],
      })
    ).json();
    bot = criado.bot;
    const session = (
      await (
        await fetch(`http://127.0.0.1:${server.port}/api/bots/session`, {
          method: "POST",
          headers: { Authorization: `Bot ${criado.token}` },
        })
      ).json()
    ).session;

    ws = new WebSocket(`ws://127.0.0.1:${server.port}/bots/gateway`);
    ws.on("message", () => {});
    await new Promise((r) => ws.once("open", r));
    ws.send(
      JSON.stringify({
        op: 2,
        d: {
          sessao: session,
          intents: ["MESSAGES"],
          comandos: [
            { commandName: "ping", description: "responde pong" },
            { nome: "!ECO" },
            { nome: "com espaço" },
          ],
        },
      }),
    );
    await new Promise((r) => setTimeout(r, 150));

    // A guest in the room is the one asking, as a client would.
    humano = new WebSocket(`ws://127.0.0.1:${server.port}`);
    humano.on("message", (bruto) => doHumano.push(JSON.parse(String(bruto))));
    await new Promise((r) => humano.once("open", r));
    humano.send(JSON.stringify({ type: "client", protocol: 2, version: "1.10.1" }));
    await esperar((m) => m.type === "session");
    humano.send(JSON.stringify({ type: "guest", guestName: "Convidado" }));
    await esperar((m) => m.type === "authenticated");
    humano.send(JSON.stringify({ type: "join-room", code: "PATIO" }));
    await esperar((m) => m.type === "room-joined");
  });

  after(() => {
    ws?.terminate();
    humano?.terminate();
  });

  it("the room returns the bot commands, with the channel prefix", async () => {
    const resposta = await pedir("PATIO");
    assert.equal(resposta.code, "PATIO");
    assert.equal(resposta.bots.length, 1, "only the bot that writes in the channel");
    const [entry] = resposta.bots;
    assert.equal(entry.userName, "painel");
    assert.equal(entry.prefix, "!");
    assert.equal(entry.prefix, "!");
    // Standardized name; the invalid leaves; guess from the name.
    assert.deepEqual(entry.commands, [
      { commandName: "ping", description: "responde pong" },
      { commandName: "eco" },
    ]);
  });

  it("channel where the bot only listens does not appear", async () => {
    const resposta = await pedir("ESTUDIO");
    assert.deepEqual(resposta.bots, []);
  });

  it("register command after connecting updates without reconnecting", async () => {
    ws.send(
      JSON.stringify({
        op: 4,
        d: { tipo: "comandos", comandos: [{ nome: "novo", descricao: "acabou de chegar" }] },
      }),
    );
    await new Promise((r) => setTimeout(r, 100));
    const resposta = await pedir("PATIO");
    assert.deepEqual(resposta.bots[0].commands, [
      { commandName: "novo", description: "acabou de chegar" },
    ]);
  });

  it("bot that is not connected does not announce anything", async () => {
    ws.close();
    await new Promise((r) => setTimeout(r, 150));
    const resposta = await pedir("PATIO");
    assert.deepEqual(resposta.bots, []);
  });
});

describe("all channels (wildcard)", () => {
  const doHumano = [];
  const doBot = [];
  let humano;
  let ws;
  let bot;

  const esperar = async (caixa, teste, ms = 4000) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const achada = [...caixa].reverse().find(teste);
      if (achada) return achada;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("the expected value did not arrive");
  };

  /**
 * Creates a text room and returns the code; Whoever created it already writes on it.
 */
  const criarSalaDeTexto = async (name) => {
    humano.send(JSON.stringify({ type: "create-room", roomName: name, kind: "text" }));
    const criada = await esperar(
      doHumano,
      (m) => m.type === "room-created" && m.roomName === name,
    );
    return criada.code;
  };

  before(async () => {
    const criado = await (
      await criarNoPainel({
        nome: "Tudo",
        canaisTexto: [{ code: "*", prefixo: "!" }],
        canaisVoz: ["*"],
        intents: ["MESSAGES"],
      })
    ).json();
    bot = criado.bot;

    humano = new WebSocket(`ws://127.0.0.1:${server.port}`);
    humano.on("message", (bruto) => doHumano.push(JSON.parse(String(bruto))));
    await new Promise((r) => humano.once("open", r));
    humano.send(JSON.stringify({ type: "client", protocol: 2, version: "1.10.1" }));
    await esperar(doHumano, (m) => m.type === "session");
    // Text room is only created per account (guest cannot delete later).
    humano.send(
      JSON.stringify({ type: "register", username: "roteirista", password: "senha-boa-123" }),
    );
    await esperar(doHumano, (m) => m.type === "auth");
    await esperar(doHumano, (m) => m.type === "authenticated");

    const session = (
      await (
        await fetch(`http://127.0.0.1:${server.port}/api/bots/session`, {
          method: "POST",
          headers: { Authorization: `Bot ${criado.token}` },
        })
      ).json()
    ).session;
    ws = new WebSocket(`ws://127.0.0.1:${server.port}/bots/gateway`);
    ws.on("message", (bruto) => doBot.push(JSON.parse(String(bruto))));
    await new Promise((r) => ws.once("open", r));
    ws.send(
      JSON.stringify({
        op: 2,
        d: { session: session, intents: ["MESSAGES"], comandos: [{ commandName: "ping" }] },
      }),
    );
    await esperar(doBot, (m) => m.t === "ready");
  });

  after(() => {
    ws?.terminate();
    humano?.terminate();
  });

  it("the panel stores the wildcard and discovery lists today's channels", async () => {
    const list = (await (await doPainel("/api/bots")).json()).bots;
    const all = list.find((item) => item.id === bot.id);
    assert.deepEqual(all.canaisTexto.map((canal) => canal.code), ["*"]);
    assert.deepEqual(all.canaisVoz, ["*"]);

  });

  it("the bot listens to a text room created before it", async () => {
    const mural = await criarSalaDeTexto("Mural");
    // The room was born after identify: the server reinscribes whoever has the wildcard.
    // The channel has a prefix `!`: only what starts with it becomes `message.created`.
    humano.send(JSON.stringify({ type: "chat:send", messageText: "!oi do mural", idLocal: "c1" }));
    const event = await esperar(
      doBot,
      (m) => m.t === "message.created" && m.d.text === "!oi do mural",
    );
    assert.equal(event.d.room, mural);
    assert.equal(event.d.authorIsBot, false);
  });

  it("the bot listens to a text room created after connection", async () => {
    const other = await criarSalaDeTexto("Oficina");
    humano.send(JSON.stringify({ type: "chat:send", messageText: "!agora aqui", idLocal: "c2" }));
    const event = await esperar(
      doBot,
      (m) => m.t === "message.created" && m.d.text === "!agora aqui",
    );
    assert.equal(event.d.room, other);
  });

  it("without the prefix, a common message does not become an event", async () => {
    const before = doBot.filter((m) => m.t === "message.created").length;
    humano.send(JSON.stringify({ type: "chat:send", messageText: "conversa solta", idLocal: "c9" }));
    // A message with a prefix after ensures that the queue has moved to the end.
    humano.send(JSON.stringify({ type: "chat:send", messageText: "!fim", idLocal: "c10" }));
    await esperar(doBot, (m) => m.t === "message.created" && m.d.text === "!fim");
    assert.equal(
      doBot.filter((m) => m.t === "message.created").length,
      before + 1,
      "only what has the prefix arrives",
    );
  });

  it("the mention goes through the channel prefix even in the wildcard", async () => {
    humano.send(JSON.stringify({ type: "chat:send", messageText: "@tudo chega aí", idLocal: "c3" }));
    const chamado = await esperar(doBot, (m) => m.t === "mention");
    assert.equal(chamado.d.text, "@tudo chega aí");
  });

  it("enter the voice chat from any room, even outside the discovery list", async () => {
    ws.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "VARANDA" } }));
    const primeira = await esperar(doBot, (m) => m.t === "voice.joined");
    assert.equal(primeira.d.code, "VARANDA");

    ws.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "ESTUDIO" } }));
    const second = await esperar(
      doBot,
      (m) => m.t === "voice.joined" && m.d.code === "ESTUDIO",
    );
    assert.equal(second.d.code, "ESTUDIO");
  });

  it("commands appear in the autocomplete of any text channel", async () => {
    const before = doHumano.length;
    humano.send(JSON.stringify({ type: "room:commands", code: "OFICINA" }));
    const resposta = await esperar(
      doHumano,
      (m, _i) =>
        doHumano.indexOf(m) >= before &&
        m.type === "room:commands" &&
        m.code === "OFICINA",
    );
    assert.equal(resposta.bots.length, 1);
    assert.equal(resposta.bots[0].prefix, "!");
    assert.equal(resposta.bots[0].prefix, "!");
    assert.deepEqual(resposta.bots[0].commands, [{ commandName: "ping" }]);
  });
});

describe("where the author is in the voice", () => {
  const doBot = [];
  const doHumano = [];
  let humano;
  let ws;

  const esperar = async (caixa, teste, ms = 4000) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const achada = [...caixa].reverse().find(teste);
      if (achada) return achada;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("the expected value did not arrive");
  };

  /**
 * Send a message and return the `message.created` that the bot received.
 */
  const speak = async (text) => {
    const before = doBot.length;
    humano.send(JSON.stringify({ type: "chat:send", messageText: text, idLocal: text }));
    return esperar(
      doBot,
      (m) =>
        doBot.indexOf(m) >= before &&
        m.t === "message.created" &&
        m.d.text === text,
    );
  };

  before(async () => {
    const criado = await (
      await criarNoPainel({
        nome: "Bussola",
        canaisTexto: [{ code: "PATIO" }],
        canaisVoz: ["PATIO", "ESTUDIO"],
        intents: ["MESSAGES"],
      })
    ).json();
    const session = (
      await (
        await fetch(`http://127.0.0.1:${server.port}/api/bots/session`, {
          method: "POST",
          headers: { Authorization: `Bot ${criado.token}` },
        })
      ).json()
    ).session;

    ws = new WebSocket(`ws://127.0.0.1:${server.port}/bots/gateway`);
    ws.on("message", (bruto) => doBot.push(JSON.parse(String(bruto))));
    await new Promise((r) => ws.once("open", r));
    ws.send(JSON.stringify({ op: 2, d: { session, intents: ["MESSAGES"] } }));
    await esperar(doBot, (m) => m.t === "ready");

    // A person with an account: they are the ones who speak in the chat and enter the voice.
    humano = new WebSocket(`ws://127.0.0.1:${server.port}`);
    humano.on("message", (bruto) => doHumano.push(JSON.parse(String(bruto))));
    await new Promise((r) => humano.once("open", r));
    humano.send(JSON.stringify({ type: "client", protocol: 2, version: "1.10.1" }));
    await esperar(doHumano, (m) => m.type === "session");
    humano.send(
      JSON.stringify({ type: "register", username: "bussola", password: "senha-boa-123" }),
    );
    await esperar(doHumano, (m) => m.type === "auth");
    await esperar(doHumano, (m) => m.type === "authenticated");
    humano.send(JSON.stringify({ type: "join-room", code: "PATIO" }));
    await esperar(doHumano, (m) => m.type === "room-joined");
  });

  after(() => {
    ws?.terminate();
    humano?.terminate();
  });

  it("says which voice room the author is in, at the event itself", async () => {
    const event = await speak("oi de dentro da voz");
    assert.partialDeepStrictEqual(event.d.authorVoice, { code: "PATIO", name: "Pátio" });
  });

  it("accompanies the person when they change voice rooms", async () => {
    // The person goes to the Studio voice, but continues writing in the Patio (it is
    // where the bot listens). The event needs to say that she is in the Studio.
    humano.send(JSON.stringify({ type: "join-room", code: "ESTUDIO" }));
    await esperar(
      doHumano,
      (m) => m.type === "room-joined" && m.room?.code === "ESTUDIO",
    );
    humano.send(JSON.stringify({ type: "chat:peek", room: "PATIO" }));
    await esperar(
      doHumano,
      (m) => m.type === "chat:history" && m.room === "PATIO",
    );

    const event = await speak("agora do estúdio");
    assert.equal(event.d.room, "PATIO");
    assert.partialDeepStrictEqual(event.d.authorVoice, { code: "ESTUDIO", name: "Estúdio" });
  });

  it("`null` when the author is out of voice (reading the room from outside)", async () => {
    humano.send(JSON.stringify({ type: "leave-room" }));
    // Outside of the voice, but reading the Pátio: it is written like this by `chat:peek`.
    humano.send(JSON.stringify({ type: "chat:peek", room: "PATIO" }));
    await esperar(
      doHumano,
      (m) => m.type === "chat:history" && m.room === "PATIO",
    );
    const event = await speak("de fora da voz");
    assert.equal(event.d.room, "PATIO");
    assert.equal(event.d.authorVoice, null);
  });
});

describe("panel: revoke and delete", () => {
  it("revoking drops the token instantly", async () => {
    const [bot] = (await (await doPainel("/api/bots")).json()).bots;
    const girado = await (
      await doPainel(`/api/bots/${bot.id}/token`, {
        method: "POST",
        headers: { "X-Vertice-Admin": "1" },
      })
    ).json();
    await doPainel(`/api/bots/${bot.id}/token`, {
      method: "DELETE",
      headers: { "X-Vertice-Admin": "1" },
    });
    const resposta = await fetch(
      `http://127.0.0.1:${server.port}/api/bots/gateway`,
      { headers: { Authorization: `Bot ${girado.token}` } },
    );
    assert.equal(resposta.status, 401);
  });

  it("deleting removes the bot from the list", async () => {
    const bots = (await (await doPainel("/api/bots")).json()).bots;
    for (const bot of bots) {
      const resposta = await doPainel(`/api/bots/${bot.id}`, {
        method: "DELETE",
        headers: { "X-Vertice-Admin": "1" },
      });
      assert.equal(resposta.status, 204);
    }
    assert.deepEqual((await (await doPainel("/api/bots")).json()).bots, []);
  });
});

});

describe("wildcard listens to the chat of voice rooms too", () => {
  let bot;
  let humano;
  let ws;
  const eventos = [];

  const esperar = async (teste, ms = 4000) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const achada = [...eventos].reverse().find(teste);
      if (achada) return achada;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("the expected event did not arrive");
  };

  before(async () => {
    const criado = await (
      await criarNoPainel({
        nome: "Wildcard",
        // `*` means every room, not only the ones created as text rooms: a
        // voice room has chat too.
        canaisTexto: [{ code: "*", prefixo: "!" }],
        intents: ["MESSAGES"],
      })
    ).json();
    bot = criado.bot;
    const session = (
      await (
        await fetch(`http://127.0.0.1:${server.port}/api/bots/session`, {
          method: "POST",
          headers: { Authorization: `Bot ${criado.token}` },
        })
      ).json()
    ).session;

    ws = new WebSocket(`ws://127.0.0.1:${server.port}/bots/gateway`);
    ws.on("message", (bruto) => eventos.push(JSON.parse(String(bruto))));
    await new Promise((r) => ws.once("open", r));
    ws.send(JSON.stringify({ op: 2, d: { session, intents: ["MESSAGES"] } }));
    await esperar((m) => m.t === "ready");

    humano = new WebSocket(`ws://127.0.0.1:${server.port}`);
    humano.on("message", () => {});
    await new Promise((r) => humano.once("open", r));
    humano.send(JSON.stringify({ type: "client", protocol: 2, version: "1.10.1" }));
    humano.send(JSON.stringify({ type: "guest", guestName: "Convidado" }));
    await new Promise((r) => setTimeout(r, 100));
    humano.send(JSON.stringify({ type: "join-room", code: "PATIO" }));
    await new Promise((r) => setTimeout(r, 150));
  });

  after(() => {
    ws?.terminate();
    humano?.terminate();
  });

  it("the bot receives `!ping` written in the voice room chat", async () => {
    humano.send(
      JSON.stringify({ type: "chat:send", messageText: "!ping", idLocal: "wild-1" }),
    );
    const evento = await esperar(
      (m) => m.t === "message.created" && m.d.text === "!ping",
    );
    assert.equal(evento.d.room, "PATIO");
    assert.equal(evento.d.author, "Convidado");
    assert.equal(evento.d.authorIsBot, false);
  });
});
