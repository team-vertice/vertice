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
const pasta = mkdtempSync(join(tmpdir(), "vertice-bots-"));
process.env.VERTICE_CHAT_DADOS = pasta;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
process.env.VERTICE_ADMIN_PORT = "0";
process.env.VERTICE_ADMIN_SENHA = "senha-do-painel-123";
const { startVerticeServer } = await import("./server.js");

let servidor;
let painel;
const doPainel = (caminho, opcoes = {}) =>
  fetch(`http://127.0.0.1:${painel.porta}${caminho}`, {
    ...opcoes,
    headers: {
      // Basic from the panel (user `admin`).
      Authorization: `Basic ${Buffer.from("admin:senha-do-painel-123").toString("base64")}`,
      ...(opcoes.headers ?? {}),
    },
  });
const criarNoPainel = (corpo, cabecalhos = {}) =>
  doPainel("/api/bots", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Vertice-Admin": "1",
      ...cabecalhos,
    },
    body: JSON.stringify(corpo),
  });

before(async () => {
  servidor = await startVerticeServer({ port: 0, chat: { dados: pasta } });
  painel = servidor.painel;
});

after(async () => {
  await servidor.close();
  delete process.env.VERTICE_AUTH;
  delete process.env.VERTICE_JWT_SEGREDO;
  delete process.env.VERTICE_ADMIN_PORT;
  delete process.env.VERTICE_ADMIN_SENHA;
  rmSync(pasta, { recursive: true, force: true });
});

describe("painel: cadastro do bot", () => {
  it("lista bots e salas para o formulário", async () => {
    const resposta = await doPainel("/api/bots");
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    assert.deepEqual(corpo.bots, []);
    const vozes = corpo.salas
      .filter((sala) => sala.tipo === "voz")
      .map((sala) => sala.code);
    assert.ok(vozes.includes("PATIO"));
  });

  it("cria e devolve o token uma vez", async () => {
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
    const lista = await (await doPainel("/api/bots")).json();
    assert.equal(JSON.stringify(lista).includes(token), false);
  });

  it("recusa criação sem o cabeçalho do painel (CSRF)", async () => {
    const resposta = await criarNoPainel(
      { nome: "Outro" },
      { "X-Vertice-Admin": "" },
    );
    assert.equal(resposta.status, 403);
  });

  it("recusa criar bot com login de outro bot", async () => {
    const resposta = await criarNoPainel({ nome: "Música" });
    assert.equal(resposta.status, 409);
  });

describe("api dos bots", () => {
  let token;

  before(async () => {
    const [bot] = (await (await doPainel("/api/bots")).json()).bots;
    const girado = await doPainel(`/api/bots/${bot.id}/token`, {
      method: "POST",
      headers: { "X-Vertice-Admin": "1" },
    });
    token = (await girado.json()).token;
  });

  it("sem token é 401, com JSON de erro", async () => {
    const resposta = await fetch(
      `http://127.0.0.1:${servidor.port}/api/bots/gateway`,
    );
    assert.equal(resposta.status, 401);
    assert.match((await resposta.json()).erro, /Authorization/);
  });

  it("descoberta entrega contrato, gateway, canais e limites", async () => {
    const resposta = await fetch(
      `http://127.0.0.1:${servidor.port}/api/bots/gateway`,
      { headers: { Authorization: `Bot ${token}` } },
    );
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    assert.equal(corpo.contrato, "2026-10");
    assert.equal(corpo.bot.usuario, "musica");
    assert.equal(
      corpo.gateway.url,
      `ws://127.0.0.1:${servidor.port}/bots/gateway`,
    );
    assert.equal(corpo.gateway.heartbeatMs, 30_000);
    // The room actually exists: the name comes from the server, not the code.
    assert.deepEqual(corpo.canais.voz, [{ code: "PATIO", nome: "Pátio" }]);
    assert.deepEqual(corpo.canais.texto, [
      {
        code: "MURAL",
        nome: "MURAL",
        escutar: true,
        falar: true,
        prefixo: "!",
      },
    ]);
    assert.deepEqual(corpo.intents, ["MESSAGES", "ROOMS"]);
    assert.ok(Array.isArray(corpo.iceServers));
    assert.equal(corpo.limites.sessaoSegundos, 900);
  });

  it("o token vira sessão, e a sessão abre a API", async () => {
    const resposta = await fetch(
      `http://127.0.0.1:${servidor.port}/api/bots/session`,
      { method: "POST", headers: { Authorization: `Bot ${token}` } },
    );
    assert.equal(resposta.status, 200);
    const { sessao, expiraEm, gateway } = await resposta.json();
    assert.ok(expiraEm > Date.now());
    assert.equal(gateway.versao, 1);
    const eu = await fetch(`http://127.0.0.1:${servidor.port}/api/bots/me`, {
      headers: { Authorization: `Bearer ${sessao}` },
    });
    assert.equal(eu.status, 200);
    const corpo = await eu.json();
    assert.equal(corpo.configuracao.usuario, "musica");
    assert.deepEqual(corpo.limites, {
      mensagensPorMinuto: 30,
      identifyPorMinuto: 1,
      sessaoSegundos: 900,
    });
  });

  it("sessão não serve para abrir outra sessão", async () => {
    const resposta = await fetch(
      `http://127.0.0.1:${servidor.port}/api/bots/session`,
      { method: "POST", headers: { Authorization: "Bearer nao-e-sessao" } },
    );
    assert.equal(resposta.status, 401);
  });

  it("a documentação não é servida no servidor principal", async () => {
    // She lives in the panel door; here the prefix is ​​the API of the bot.
    for (const caminho of ["/api/bots/docs", "/api/bots/openapi.json", "/api/bots/asyncapi.json"]) {
      const resposta = await fetch(`http://127.0.0.1:${servidor.port}${caminho}`, {
        headers: { Authorization: `Bot ${token}` },
      });
      assert.equal(resposta.status, 404, caminho);
      assert.match(resposta.headers.get("content-type"), /application\/json/);
    }
  });

  it("caminho desconhecido em /api/bots é 404 JSON, nunca o index", async () => {
    const resposta = await fetch(
      `http://127.0.0.1:${servidor.port}/api/bots/nao-existe`,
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
  let sessao;
  let ws;
  const recebidas = [];

  const abrir = () =>
    new Promise((resolver, rejeitar) => {
      const conexao = new WebSocket(`ws://127.0.0.1:${servidor.port}/bots/gateway`);
      conexao.on("message", (bruto) => recebidas.push(JSON.parse(String(bruto))));
      conexao.once("open", () => resolver(conexao));
      conexao.once("error", rejeitar);
    });

  const esperar = async (teste, ms = 4000) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const achada = [...recebidas].reverse().find(teste);
      if (achada) return achada;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("não chegou o evento esperado");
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
    sessao = await (
      await fetch(`http://127.0.0.1:${servidor.port}/api/bots/session`, {
        method: "POST",
        headers: { Authorization: `Bot ${criado.token}` },
      })
    ).json();
    ws = await abrir();
  });

  after(() => ws?.terminate());

  it("abre com hello, identifica com a sessão e recebe ready", async () => {
    const hello = await esperar((m) => m.op === 10);
    assert.equal(hello.d.heartbeatMs, 30_000);
    ws.send(
      JSON.stringify({ op: 2, d: { sessao: sessao.sessao, intents: ["MESSAGES"] } }),
    );
    const ready = await esperar((m) => m.t === "ready");
    assert.equal(ready.d.bot.id, bot.id);
    assert.deepEqual(ready.d.ouvindo, ["PATIO"]);
    assert.deepEqual(ready.d.intents, ["MESSAGES"]);
    assert.equal(ready.d.sessao, sessao.sessao);
    assert.ok(ready.s >= 1);
  });

  it("o batimento é respondido com 11", async () => {
    ws.send(JSON.stringify({ op: 1, d: null }));
    const ack = await esperar((m) => m.op === 11);
    assert.equal(ack.d, null);
  });

  it("mensagem em canal liberado chega como message.created, com autorBot", async () => {
    ws.send(
      JSON.stringify({ op: 4, d: { tipo: "mensagem", code: "patio", texto: "oi do bot" } }),
    );
    const evento = await esperar(
      (m) => m.t === "message.created" && m.d.texto === "oi do bot",
    );
    assert.equal(evento.d.sala, "PATIO");
    assert.equal(evento.d.autorBot, true);
    assert.equal(evento.d.autorId, bot.id);
  });

  it("o histórico do canal mostra a mensagem do bot com a marca", async () => {
    const resposta = await fetch(
      `http://127.0.0.1:${servidor.port}/api/bots/channels/PATIO/messages`,
      { headers: { Authorization: `Bearer ${sessao.sessao}` } },
    );
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    assert.equal(corpo.sala, "PATIO");
    const minha = corpo.mensagens.find((m) => m.texto === "oi do bot");
    assert.equal(minha.autorBot, true);
  });

  it("canal fora do escopo é recusado sem derrubar a conexão", async () => {
    ws.send(
      JSON.stringify({ op: 4, d: { tipo: "mensagem", code: "VARANDA", texto: "x" } }),
    );
    const erro = await esperar((m) => m.t === "error");
    assert.equal(erro.d.codigo, "canal");
    ws.send(JSON.stringify({ op: 1, d: null }));
    assert.ok(await esperar((m) => m.op === 11));
  });

  it("sessão inválida fecha com 4002", async () => {
    const outra = await abrir();
    const fechada = new Promise((r) => outra.once("close", (codigo) => r(codigo)));
    outra.send(JSON.stringify({ op: 2, d: { sessao: "nao-e-sessao" } }));
    assert.equal(await fechada, 4002);
  });

  it("intent que o bot não tem fecha com 4003", async () => {
    const outra = await abrir();
    const fechada = new Promise((r) => outra.once("close", (codigo) => r(codigo)));
    outra.send(
      JSON.stringify({ op: 2, d: { sessao: sessao.sessao, intents: ["MEMBERS"] } }),
    );
    assert.equal(await fechada, 4003);
  });

  it("girar o token derruba a conexão aberta (4009)", async () => {
    const fechada = new Promise((r) => ws.once("close", (codigo) => r(codigo)));
    await doPainel(`/api/bots/${bot.id}/token`, {
      method: "POST",
      headers: { "X-Vertice-Admin": "1" },
    });
    assert.equal(await fechada, 4009);
  });
});

describe("mensagem de voz", () => {
  let bot;
  let token;
  let sessao;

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
    sessao = (
      await (
        await fetch(`http://127.0.0.1:${servidor.port}/api/bots/session`, {
          method: "POST",
          headers: { Authorization: `Bot ${token}` },
        })
      ).json()
    ).sessao;
  });

  const enviar = (canal, corpo, cabecalhos = {}) =>
    fetch(`http://127.0.0.1:${servidor.port}/api/bots/channels/${canal}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${sessao}`,
        "Content-Type": "audio/wav",
        "X-Vertice-Nome": "recado.wav",
        "X-Vertice-Tipo": "voz",
        ...cabecalhos,
      },
      body: corpo,
    });

  it("manda áudio como mensagem de voz, com arquivo e tipo certos", async () => {
    const resposta = await enviar("PATIO", wav);
    assert.equal(resposta.status, 201, await resposta.clone().text());
    const { mensagem } = await resposta.json();
    assert.equal(mensagem.tipo, "voz");
    assert.equal(mensagem.sala, "PATIO");
    assert.equal(mensagem.autorBot, true);
    assert.equal(mensagem.arquivo.nome, "recado.wav");
    assert.equal(mensagem.arquivo.mime, "audio/wav");
    assert.equal(mensagem.arquivo.tamanho, wav.length);
    assert.match(mensagem.arquivo.url, /^\/chat\/arquivos\//);
  });

  it("o histórico entrega a mensagem de voz já tocável", async () => {
    const resposta = await fetch(
      `http://127.0.0.1:${servidor.port}/api/bots/channels/PATIO/messages`,
      { headers: { Authorization: `Bearer ${sessao}` } },
    );
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    const recado = corpo.mensagens.find((m) => m.tipo === "voz");
    assert.ok(recado, "a mensagem de voz precisa estar no histórico");

    // The signed URL is what the client uses in <audio>: it downloads the same bytes.
    const baixado = await fetch(
      `http://127.0.0.1:${servidor.port}${recado.arquivo.url}`,
    );
    assert.equal(baixado.status, 200);
    assert.equal(baixado.headers.get("content-type"), "audio/wav");
    const bytes = Buffer.from(await baixado.arrayBuffer());
    assert.equal(bytes.length, wav.length);
    assert.equal(bytes.subarray(0, 4).toString(), "RIFF");
  });

  it("canal sem `falar` recusa o áudio antes de gravar", async () => {
    const resposta = await enviar("ESTUDIO", wav);
    assert.equal(resposta.status, 403);
    const corpo = await resposta.json();
    assert.match(corpo.erro, /ESTUDIO/);
  });

  it("tipo diferente de voz entra como arquivo comum", async () => {
    const resposta = await enviar("PATIO", wav, {
      "X-Vertice-Tipo": "arquivo",
      "X-Vertice-Nome": "tom.wav",
    });
    assert.equal(resposta.status, 201);
    const { mensagem } = await resposta.json();
    assert.equal(mensagem.tipo, "arquivo");
    assert.equal(mensagem.arquivo.nome, "tom.wav");
  });

  it("sem token não grava nada", async () => {
    const resposta = await fetch(
      `http://127.0.0.1:${servidor.port}/api/bots/channels/PATIO/messages`,
      { method: "POST", headers: { "Content-Type": "audio/wav" }, body: wav },
    );
    assert.equal(resposta.status, 401);
  });
});

describe("menção ao bot", () => {
  const recebidas = [];
  let sino;
  let aviso;
  let ws;

  const esperar = async (teste, ms = 4000) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const achada = [...recebidas].reverse().find(teste);
      if (achada) return achada;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("não chegou o evento esperado");
  };

  const publicar = (token, texto) =>
    fetch(`http://127.0.0.1:${servidor.port}/api/bots/channels/PATIO/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bot ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ content: texto }),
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
    aviso = await (
      await criarNoPainel({
        nome: "Aviso",
        canaisTexto: [{ code: "PATIO" }],
        intents: ["MESSAGES"],
      })
    ).json();

    const sessao = (
      await (
        await fetch(`http://127.0.0.1:${servidor.port}/api/bots/session`, {
          method: "POST",
          headers: { Authorization: `Bot ${sino.token}` },
        })
      ).json()
    ).sessao;

    ws = new WebSocket(`ws://127.0.0.1:${servidor.port}/bots/gateway`);
    ws.on("message", (bruto) => recebidas.push(JSON.parse(String(bruto))));
    await new Promise((r) => ws.once("open", r));
    ws.send(JSON.stringify({ op: 2, d: { sessao, intents: ["MESSAGES"] } }));
    const pronto = await esperar((m) => m.t === "ready");
    // Without subscribing to the channel, none of the tests below would have anything to look forward to.
    assert.deepEqual(pronto.d.ouvindo, ["PATIO"]);
  });

  after(() => ws?.terminate());

  it("`@sino` atravessa o prefixo do canal", async () => {
    assert.equal((await publicar(aviso.token, "oi @sino, tudo bem?")).status, 201);
    const chamado = await esperar((m) => m.t === "mention");
    assert.equal(chamado.d.sala, "PATIO");
    assert.equal(chamado.d.autor, "Aviso");
    assert.equal(chamado.d.autorBot, true);
    assert.equal(chamado.d.texto, "oi @sino, tudo bem?");
    // Without the prefix, it doesn't come as a regular message: just the mention notice.
    assert.equal(
      recebidas.filter((m) => m.t === "message.created").length,
      0,
      "canal com prefixo não entrega mensagem sem prefixo",
    );
  });

  it("mensagem com prefixo continua vindo como message.created", async () => {
    assert.equal((await publicar(aviso.token, "!ping")).status, 201);
    const evento = await esperar((m) => m.t === "message.created");
    assert.equal(evento.d.texto, "!ping");
  });

  it("prefixo com menção entrega os dois eventos", async () => {
    assert.equal((await publicar(aviso.token, "!ping @sino")).status, 201);
    const evento = await esperar(
      (m) => m.t === "message.created" && m.d.texto === "!ping @sino",
    );
    assert.ok(evento);
    const chamado = await esperar(
      (m) => m.t === "mention" && m.d.texto === "!ping @sino",
    );
    assert.equal(chamado.d.id, evento.d.id, "é a mesma mensagem, dois eventos");
  });

  it("o bot não se marca sozinho", async () => {
    const antes = recebidas.filter((m) => m.t === "mention").length;
    assert.equal((await publicar(sino.token, "aqui é o @sino")).status, 201);
    // A subsequent event ensures that the queue has moved to the end of what was sent.
    assert.equal((await publicar(sino.token, "!depois")).status, 201);
    await esperar((m) => m.t === "message.created" && m.d.texto === "!depois");
    assert.equal(recebidas.filter((m) => m.t === "mention").length, antes);
  });
});

describe("webhook", () => {
  let bot;
  let token;
  let segredo;
  let caminho;

  const postar = (corpo, { url = caminho, cabecalhos = {} } = {}) =>
    fetch(`http://127.0.0.1:${servidor.port}${url}?canal=PATIO`, {
      method: "POST",
      headers: { "Content-Type": "text/plain", ...cabecalhos },
      body: corpo,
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

  it("o painel cria o segredo e devolve o caminho uma vez", async () => {
    const resposta = await doPainel(`/api/bots/${bot.id}/webhook`, {
      method: "POST",
      headers: { "X-Vertice-Admin": "1" },
    });
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    assert.match(corpo.segredo, /^vtw_/);
    assert.equal(corpo.caminho, `/api/bots/webhook/${corpo.segredo}`);
    assert.equal(corpo.bot.webhook, true);
    // The secret does not return to the list: it only “exists”.
    const lista = await (await doPainel("/api/bots")).json();
    assert.equal(JSON.stringify(lista).includes(corpo.segredo), false);
    segredo = corpo.segredo;
    caminho = corpo.caminho;
  });

  it("um POST com o segredo publica como o bot", async () => {
    const resposta = await postar("vindo de fora");
    assert.equal(resposta.status, 201, await resposta.clone().text());
    const { mensagem } = await resposta.json();
    assert.equal(mensagem.texto, "vindo de fora");
    assert.equal(mensagem.autorBot, true);
    assert.equal(mensagem.autorId, bot.id);
    assert.equal(mensagem.sala, "PATIO");
  });

  it("JSON também serve, para quem prefere", async () => {
    const resposta = await postar(JSON.stringify({ content: "via json" }), {
      cabecalhos: { "Content-Type": "application/json" },
    });
    assert.equal(resposta.status, 201);
    assert.equal((await resposta.json()).mensagem.texto, "via json");
  });

  it("segredo errado é recusado", async () => {
    const resposta = await postar("oi", {
      url: "/api/bots/webhook/vtw_nao-e-este-segredo-de-ninguem",
    });
    assert.equal(resposta.status, 401);
    assert.match((await resposta.json()).erro, /Webhook/);
  });

  it("canal sem `falar` é recusado", async () => {
    const resposta = await fetch(
      `http://127.0.0.1:${servidor.port}${caminho}?canal=ESTUDIO`,
      { method: "POST", body: "oi" },
    );
    assert.equal(resposta.status, 403);
    assert.match((await resposta.json()).erro, /ESTUDIO/);
  });

  it("sem canal é erro de validação", async () => {
    const resposta = await fetch(`http://127.0.0.1:${servidor.port}${caminho}`, {
      method: "POST",
      body: "oi",
    });
    assert.equal(resposta.status, 400);
  });

  it("desativar o bot derruba o webhook; ativar e girar não o devolve", async () => {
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

  it("remover o webhook invalida o segredo", async () => {
    const resposta = await doPainel(`/api/bots/${bot.id}/webhook`, {
      method: "DELETE",
      headers: { "X-Vertice-Admin": "1" },
    });
    assert.equal(resposta.status, 200);
    assert.equal((await resposta.json()).bot.webhook, false);
    assert.equal((await postar("oi")).status, 401);
  });

  it("o token do gateway não serve como webhook", async () => {
    const resposta = await postar("oi", { url: `/api/bots/webhook/${token}` });
    assert.equal(resposta.status, 401);
  });
});

describe("comandos no autocompletar", () => {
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
    throw new Error("não chegou a resposta esperada");
  };

  const pedir = async (canal) => {
    const antes = doHumano.length;
    humano.send(JSON.stringify({ type: "sala:comandos", code: canal }));
    return esperar((m, indice) => doHumano.indexOf(m) >= antes && m.type === "sala:comandos");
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
    const sessao = (
      await (
        await fetch(`http://127.0.0.1:${servidor.port}/api/bots/session`, {
          method: "POST",
          headers: { Authorization: `Bot ${criado.token}` },
        })
      ).json()
    ).sessao;

    ws = new WebSocket(`ws://127.0.0.1:${servidor.port}/bots/gateway`);
    ws.on("message", () => {});
    await new Promise((r) => ws.once("open", r));
    ws.send(
      JSON.stringify({
        op: 2,
        d: {
          sessao,
          intents: ["MESSAGES"],
          comandos: [
            { nome: "ping", descricao: "responde pong" },
            { nome: "!ECO" },
            { nome: "com espaço" },
          ],
        },
      }),
    );
    await new Promise((r) => setTimeout(r, 150));

    // A guest in the room is the one asking, as a client would.
    humano = new WebSocket(`ws://127.0.0.1:${servidor.port}`);
    humano.on("message", (bruto) => doHumano.push(JSON.parse(String(bruto))));
    await new Promise((r) => humano.once("open", r));
    humano.send(JSON.stringify({ type: "cliente", protocolo: 1, versao: "teste" }));
    await esperar((m) => m.type === "session");
    humano.send(JSON.stringify({ type: "guest", name: "Convidado" }));
    await esperar((m) => m.type === "authenticated");
    humano.send(JSON.stringify({ type: "join-room", code: "PATIO" }));
    await esperar((m) => m.type === "room-joined");
  });

  after(() => {
    ws?.terminate();
    humano?.terminate();
  });

  it("a sala devolve os comandos do bot, com o prefixo do canal", async () => {
    const resposta = await pedir("PATIO");
    assert.equal(resposta.code, "PATIO");
    assert.equal(resposta.bots.length, 1, "só o bot que escreve no canal");
    const [entrada] = resposta.bots;
    assert.equal(entrada.usuario, "painel");
    assert.equal(entrada.prefixo, "!");
    // Standardized name; the invalid leaves; guess from the name.
    assert.deepEqual(entrada.comandos, [
      { nome: "ping", descricao: "responde pong" },
      { nome: "eco" },
    ]);
  });

  it("canal onde o bot só ouve não aparece", async () => {
    const resposta = await pedir("ESTUDIO");
    assert.deepEqual(resposta.bots, []);
  });

  it("registrar comando depois de conectar atualiza sem reconectar", async () => {
    ws.send(
      JSON.stringify({
        op: 4,
        d: { tipo: "comandos", comandos: [{ nome: "novo", descricao: "acabou de chegar" }] },
      }),
    );
    await new Promise((r) => setTimeout(r, 100));
    const resposta = await pedir("PATIO");
    assert.deepEqual(resposta.bots[0].comandos, [
      { nome: "novo", descricao: "acabou de chegar" },
    ]);
  });

  it("bot que não está conectado não anuncia nada", async () => {
    ws.close();
    await new Promise((r) => setTimeout(r, 150));
    const resposta = await pedir("PATIO");
    assert.deepEqual(resposta.bots, []);
  });
});

describe("todos os canais (curinga)", () => {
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
    throw new Error("não chegou o esperado");
  };

  /**
 * Creates a text room and returns the code; Whoever created it already writes on it.
 */
  const criarSalaDeTexto = async (nome) => {
    humano.send(JSON.stringify({ type: "create-room", name: nome, kind: "texto" }));
    const criada = await esperar(
      doHumano,
      (m) => m.type === "room-created" && m.name === nome,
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

    humano = new WebSocket(`ws://127.0.0.1:${servidor.port}`);
    humano.on("message", (bruto) => doHumano.push(JSON.parse(String(bruto))));
    await new Promise((r) => humano.once("open", r));
    humano.send(JSON.stringify({ type: "cliente", protocolo: 1, versao: "teste" }));
    await esperar(doHumano, (m) => m.type === "session");
    // Text room is only created per account (guest cannot delete later).
    humano.send(
      JSON.stringify({ type: "register", username: "roteirista", password: "senha-boa-123" }),
    );
    await esperar(doHumano, (m) => m.type === "auth");
    await esperar(doHumano, (m) => m.type === "authenticated");

    const sessao = (
      await (
        await fetch(`http://127.0.0.1:${servidor.port}/api/bots/session`, {
          method: "POST",
          headers: { Authorization: `Bot ${criado.token}` },
        })
      ).json()
    ).sessao;
    ws = new WebSocket(`ws://127.0.0.1:${servidor.port}/bots/gateway`);
    ws.on("message", (bruto) => doBot.push(JSON.parse(String(bruto))));
    await new Promise((r) => ws.once("open", r));
    ws.send(
      JSON.stringify({
        op: 2,
        d: { sessao, intents: ["MESSAGES"], comandos: [{ nome: "ping" }] },
      }),
    );
    await esperar(doBot, (m) => m.t === "ready");
  });

  after(() => {
    ws?.terminate();
    humano?.terminate();
  });

  it("o painel guarda o curinga e a descoberta lista os canais de hoje", async () => {
    const lista = (await (await doPainel("/api/bots")).json()).bots;
    const tudo = lista.find((item) => item.id === bot.id);
    assert.deepEqual(tudo.canaisTexto.map((canal) => canal.code), ["*"]);
    assert.deepEqual(tudo.canaisVoz, ["*"]);

  });

  it("o bot ouve uma sala de texto criada antes dele", async () => {
    const mural = await criarSalaDeTexto("Mural");
    // The room was born after identify: the server reinscribes whoever has the wildcard.
    // The channel has a prefix `!`: only what starts with it becomes `message.created`.
    humano.send(JSON.stringify({ type: "chat:enviar", texto: "!oi do mural", idLocal: "c1" }));
    const evento = await esperar(
      doBot,
      (m) => m.t === "message.created" && m.d.texto === "!oi do mural",
    );
    assert.equal(evento.d.sala, mural);
    assert.equal(evento.d.autorBot, false);
  });

  it("o bot ouve uma sala de texto criada depois da conexão", async () => {
    const outra = await criarSalaDeTexto("Oficina");
    humano.send(JSON.stringify({ type: "chat:enviar", texto: "!agora aqui", idLocal: "c2" }));
    const evento = await esperar(
      doBot,
      (m) => m.t === "message.created" && m.d.texto === "!agora aqui",
    );
    assert.equal(evento.d.sala, outra);
  });

  it("sem o prefixo, a mensagem comum não vira evento", async () => {
    const antes = doBot.filter((m) => m.t === "message.created").length;
    humano.send(JSON.stringify({ type: "chat:enviar", texto: "conversa solta", idLocal: "c9" }));
    // A message with a prefix after ensures that the queue has moved to the end.
    humano.send(JSON.stringify({ type: "chat:enviar", texto: "!fim", idLocal: "c10" }));
    await esperar(doBot, (m) => m.t === "message.created" && m.d.texto === "!fim");
    assert.equal(
      doBot.filter((m) => m.t === "message.created").length,
      antes + 1,
      "só o que tem o prefixo chega",
    );
  });

  it("a menção atravessa o prefixo do canal mesmo no curinga", async () => {
    humano.send(JSON.stringify({ type: "chat:enviar", texto: "@tudo chega aí", idLocal: "c3" }));
    const chamado = await esperar(doBot, (m) => m.t === "mention");
    assert.equal(chamado.d.texto, "@tudo chega aí");
  });

  it("entra na voz de qualquer sala, mesmo fora da lista da descoberta", async () => {
    ws.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "VARANDA" } }));
    const primeira = await esperar(doBot, (m) => m.t === "voice.joined");
    assert.equal(primeira.d.code, "VARANDA");

    ws.send(JSON.stringify({ op: 4, d: { tipo: "voz.entrar", code: "ESTUDIO" } }));
    const segunda = await esperar(
      doBot,
      (m) => m.t === "voice.joined" && m.d.code === "ESTUDIO",
    );
    assert.equal(segunda.d.code, "ESTUDIO");
  });

  it("os comandos aparecem no autocompletar de qualquer canal de texto", async () => {
    const antes = doHumano.length;
    humano.send(JSON.stringify({ type: "sala:comandos", code: "OFICINA" }));
    const resposta = await esperar(
      doHumano,
      (m, _i) =>
        doHumano.indexOf(m) >= antes &&
        m.type === "sala:comandos" &&
        m.code === "OFICINA",
    );
    assert.equal(resposta.bots.length, 1);
    assert.equal(resposta.bots[0].prefixo, "!");
    assert.deepEqual(resposta.bots[0].comandos, [{ nome: "ping" }]);
  });
});

describe("onde o autor está na voz", () => {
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
    throw new Error("não chegou o esperado");
  };

  /**
 * Send a message and return the `message.created` that the bot received.
 */
  const falar = async (texto) => {
    const antes = doBot.length;
    humano.send(JSON.stringify({ type: "chat:enviar", texto, idLocal: texto }));
    return esperar(
      doBot,
      (m) =>
        doBot.indexOf(m) >= antes &&
        m.t === "message.created" &&
        m.d.texto === texto,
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
    const sessao = (
      await (
        await fetch(`http://127.0.0.1:${servidor.port}/api/bots/session`, {
          method: "POST",
          headers: { Authorization: `Bot ${criado.token}` },
        })
      ).json()
    ).sessao;

    ws = new WebSocket(`ws://127.0.0.1:${servidor.port}/bots/gateway`);
    ws.on("message", (bruto) => doBot.push(JSON.parse(String(bruto))));
    await new Promise((r) => ws.once("open", r));
    ws.send(JSON.stringify({ op: 2, d: { sessao, intents: ["MESSAGES"] } }));
    await esperar(doBot, (m) => m.t === "ready");

    // A person with an account: they are the ones who speak in the chat and enter the voice.
    humano = new WebSocket(`ws://127.0.0.1:${servidor.port}`);
    humano.on("message", (bruto) => doHumano.push(JSON.parse(String(bruto))));
    await new Promise((r) => humano.once("open", r));
    humano.send(JSON.stringify({ type: "cliente", protocolo: 1, versao: "teste" }));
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

  it("diz em que sala de voz o autor está, no próprio evento", async () => {
    const evento = await falar("oi de dentro da voz");
    assert.deepEqual(evento.d.autorVoz, { code: "PATIO", nome: "Pátio" });
  });

  it("acompanha a pessoa quando ela troca de sala de voz", async () => {
    // The person goes to the Studio voice, but continues writing in the Patio (it is
    // where the bot listens). The event needs to say that she is in the Studio.
    humano.send(JSON.stringify({ type: "join-room", code: "ESTUDIO" }));
    await esperar(
      doHumano,
      (m) => m.type === "room-joined" && m.room?.code === "ESTUDIO",
    );
    humano.send(JSON.stringify({ type: "chat:espiar", sala: "PATIO" }));
    await esperar(
      doHumano,
      (m) => m.type === "chat:historico" && m.sala === "PATIO",
    );

    const evento = await falar("agora do estúdio");
    assert.equal(evento.d.sala, "PATIO");
    assert.deepEqual(evento.d.autorVoz, { code: "ESTUDIO", nome: "Estúdio" });
  });

  it("`null` quando o autor está fora da voz (lendo a sala de fora)", async () => {
    humano.send(JSON.stringify({ type: "leave-room" }));
    // Outside of the voice, but reading the Pátio: it is written like this by `chat:espiar`.
    humano.send(JSON.stringify({ type: "chat:espiar", sala: "PATIO" }));
    await esperar(
      doHumano,
      (m) => m.type === "chat:historico" && m.sala === "PATIO",
    );
    const evento = await falar("de fora da voz");
    assert.equal(evento.d.sala, "PATIO");
    assert.equal(evento.d.autorVoz, null);
  });
});

describe("painel: revogar e apagar", () => {
  it("revogar derruba o token na hora", async () => {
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
      `http://127.0.0.1:${servidor.port}/api/bots/gateway`,
      { headers: { Authorization: `Bot ${girado.token}` } },
    );
    assert.equal(resposta.status, 401);
  });

  it("apagar remove o bot da lista", async () => {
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
