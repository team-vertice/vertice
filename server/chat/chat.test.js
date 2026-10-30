// The entire chat through its public interface: just what server.js uses. The door of the
// rooms is false, the database is SQLite in memory and the files go to a temporary folder —
// nothing here depends on the rest of the server.
import { strict as assert } from "node:assert";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { criarChat } from "./index.js";

const DIA = 24 * 60 * 60 * 1000;

/**
 * Memory rooms: sockets are objects that store what they received.
 */
function salasFalsas() {
  const rooms = new Map();
  const protegidas = new Set();
  const visitantes = new Set();
  const port = {
    salaProtegida: (codigo) => protegidas.has(codigo),
    salaDe: (socket) => socket.sala ?? null,
    membros: (codigo) => [...(rooms.get(codigo) ?? [])],
    enviar: (socket, message) => socket.caixa.push(message),
    socketPorToken: (token) =>
      [...rooms.values(), visitantes].flatMap((s) => [...s]).find((s) => s.token === token) ?? null,
    salasExistentes: () => [...rooms.keys()],
  };
  const entrar = (name, room) => {
    const socket = { name: name, sala: room, token: `token-${name}`, caixa: [] };
    if (!rooms.has(room)) rooms.set(room, new Set());
    rooms.get(room).add(socket);
    return socket;
  };
  // Who hasn't entered any room, but is logged in and has a name.
  const guest = (name) => {
    const socket = { name: name, sala: null, token: `token-${name}`, caixa: [] };
    visitantes.add(socket);
    return socket;
  };
  return { porta: port, entrar, salas: rooms, protegidas, visitante: guest };
}

const ultima = (socket, tipo) =>
  [...socket.caixa].reverse().find((message) => message.type === tipo);

let pasta;
let relogio;
const abertos = [];

// With this variable, the same suite runs against Postgres — this is what proves that the
// queries are worth the same in both banks. Without it, SQLite in memory.
const POSTGRES = process.env.VERTICE_TESTE_DATABASE_URL;
// The DELETE tests drop the table in each case. In a real database this would destroy the
// production conversation — has already happened. It only runs on a "…_test" bench.
if (POSTGRES && !/_teste$/.test(new URL(POSTGRES).pathname.slice(1)))
  throw new Error(
    `VERTICE_TESTE_DATABASE_URL precisa apontar para um banco terminado em "_teste" (recebido: ${new URL(POSTGRES).pathname.slice(1)}). Os testes apagam a tabela.`,
  );

async function esvaziarPostgres() {
  const { default: pg } = await import("pg");
  const cliente = new pg.Client({ connectionString: POSTGRES });
  await cliente.connect();
  await cliente.query("delete from mensagens").catch(() => {}); // 1st time: table does not exist yet
  await cliente.end();
}

async function montar({ dias = null, maxMb = 1, salas = salasFalsas(), buscarPrevia = null } = {}) {
  pasta = await mkdtemp(join(tmpdir(), "vertice-chat-"));
  relogio = { agora: 1_000_000_000_000 };
  if (POSTGRES) await esvaziarPostgres();
  const chat = await criarChat({
    salas: salas.porta,
    dados: pasta,
    databaseUrl: POSTGRES,
    arquivoDoBanco: ":memory:",
    dias,
    maxMb,
    buscarPrevia,
    agora: () => relogio.agora,
  });
  abertos.push(chat);
  return { chat, ...salas };
}

after(async () => {
  for (const chat of abertos) await chat.encerrar();
});

describe("messages", () => {
  it("whoever is in the room writes and everyone in the room receives it", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const bia = entrar("bia", "PATIO");
    const fora = entrar("caio", "ESTUDIO");

    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "oi", idLocal: "l1" });

    const recebida = ultima(bia, "chat:mensagem");
    assert.equal(recebida.mensagem.texto, "oi");
    assert.equal(recebida.mensagem.autor, "ana");
    assert.equal(ultima(ana, "chat:mensagem").idLocal, "l1");
    assert.equal(ultima(fora, "chat:mensagem"), undefined);
  });

  it("outside a room, no one writes", async () => {
    const { chat } = await montar();
    const solto = { name: "x", sala: null, caixa: [] };
    await chat.aoMensagem(solto, { type: "chat:enviar", texto: "oi" });
    assert.ok(ultima(solto, "chat:erro"));
  });

  it("empty or oversized text is rejected", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "   " });
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "a".repeat(5000) });
    assert.equal(ultima(ana, "chat:mensagem"), undefined);
  });

  it("history is only from the room itself, from oldest to newest", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const caio = entrar("caio", "ESTUDIO");
    for (const text of ["um", "dois"]) {
      relogio.agora += 1000;
      await chat.aoMensagem(ana, { type: "chat:enviar", texto: text });
    }
    await chat.aoMensagem(caio, { type: "chat:enviar", texto: "outra sala" });

    await chat.aoMensagem(ana, { type: "chat:historico" });
    const historico = ultima(ana, "chat:historico");
    assert.deepEqual(historico.mensagens.map((m) => m.texto), ["um", "dois"]);
    assert.equal(historico.temMais, false);
  });

  it("paginates history backwards", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    for (let i = 0; i < 120; i += 1) {
      relogio.agora += 1000;
      await chat.aoMensagem(ana, { type: "chat:enviar", texto: `m${i}` });
    }
    await chat.aoMensagem(ana, { type: "chat:historico" });
    const primeira = ultima(ana, "chat:historico");
    assert.equal(primeira.mensagens.length, 100);
    assert.equal(primeira.temMais, true);
    assert.equal(primeira.mensagens.at(-1).texto, "m119");

    await chat.aoMensagem(ana, {
      type: "chat:historico",
      antesDe: primeira.mensagens[0].criadaEm,
    });
    const second = ultima(ana, "chat:historico");
    assert.equal(second.mensagens.length, 20);
    assert.equal(second.temMais, false);
  });
});

describe("link previews", () => {
  const previaFalsa = (pedidos) => async (url) => {
    pedidos.push(url);
    return { url, titulo: "Título da página", descricao: null, imagem: null, site: "exemplo.com" };
  };
  const esperarPrevia = async (socket) => {
    for (let i = 0; i < 50 && !ultima(socket, "chat:previa"); i++) await new Promise((r) => setTimeout(r, 10));
    return ultima(socket, "chat:previa");
  };

  it("fetches the link preview, notifies the room and saves it in history", async () => {
    const pedidos = [];
    const { chat, entrar } = await montar({ buscarPrevia: previaFalsa(pedidos) });
    const ana = entrar("ana", "PATIO");
    const bia = entrar("bia", "PATIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "olha https://exemplo.com/artigo." });
    const notice = await esperarPrevia(bia);
    assert.equal(notice.previa.titulo, "Título da página");
    assert.deepEqual(pedidos, ["https://exemplo.com/artigo"]);
    await chat.aoMensagem(bia, { type: "chat:historico" });
    assert.equal(ultima(bia, "chat:historico").mensagens[0].previa.site, "exemplo.com");
  });

  it("YouTube (which has its own player) and links inside code are not fetched", async () => {
    const pedidos = [];
    const { chat, entrar } = await montar({ buscarPrevia: previaFalsa(pedidos) });
    const ana = entrar("ana", "PATIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "https://youtu.be/dQw4w9WgXcQ" });
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "```\nhttps://interno.local/x\n```" });
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(pedidos, []);
  });

  it("without a preview fetcher (previews off), nothing is fetched", async () => {
    const { chat, entrar } = await montar({ buscarPrevia: null });
    const ana = entrar("ana", "PATIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "https://exemplo.com" });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(ultima(ana, "chat:previa"), undefined);
  });
});

describe("chat without joining the call", () => {
  it("an outsider reads the history of a room without a password", async () => {
    const { chat, entrar, visitante } = await montar();
    const ana = entrar("ana", "PATIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "oi para quem chegar" });
    const fora = visitante("caio");

    await chat.aoMensagem(fora, { type: "chat:espiar", sala: "patio" });

    const historico = ultima(fora, "chat:historico");
    assert.equal(historico.sala, "PATIO");
    assert.deepEqual(historico.mensagens.map((m) => m.texto), ["oi para quem chegar"]);
  });

  it("and receives, live, whatever is said afterwards", async () => {
    const { chat, entrar, visitante } = await montar();
    const ana = entrar("ana", "PATIO");
    const fora = visitante("caio");
    await chat.aoMensagem(fora, { type: "chat:espiar", sala: "PATIO" });

    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "agora sim" });

    assert.equal(ultima(fora, "chat:mensagem").mensagem.texto, "agora sim");
  });

  it("password-protected room: refuses, as it does today — nothing leaks", async () => {
    const { chat, entrar, visitante, protegidas } = await montar();
    const ana = entrar("ana", "COFRE");
    protegidas.add("COFRE");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "segredo" });
    const fora = visitante("caio");

    await chat.aoMensagem(fora, { type: "chat:espiar", sala: "COFRE" });
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "outro segredo" });

    assert.ok(ultima(fora, "chat:erro"));
    assert.equal(ultima(fora, "chat:historico"), undefined);
    assert.equal(ultima(fora, "chat:mensagem"), undefined);
  });

  it("room that does not exist: refuses", async () => {
    const { chat, visitante } = await montar();
    const fora = visitante("caio");
    await chat.aoMensagem(fora, { type: "chat:espiar", sala: "NADA" });
    assert.ok(ultima(fora, "chat:erro"));
  });

  // The case that went wrong: on a call, opening the chat from another room and write. The
  // chat that is on the screen counts, not the room the person is in.
  it("someone in one room who opens another room's chat writes in the open room", async () => {
    const { chat, entrar, salas } = await montar();
    const ana = entrar("ana", "PATIO");
    const caio = entrar("caio", "PATIO");
    const bia = entrar("bia", "ESTUDIO");

    await chat.aoMensagem(ana, { type: "chat:espiar", sala: "ESTUDIO" });
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "oi do estúdio", idLocal: "l7" });

    assert.equal(ultima(bia, "chat:mensagem").mensagem.texto, "oi do estúdio");
    assert.equal(ultima(ana, "chat:mensagem").idLocal, "l7");
    // Nothing went to the Courtyard, where she actually is.
    assert.equal(ultima(caio, "chat:mensagem"), undefined);
    await chat.aoMensagem(ana, { type: "chat:historico", sala: "ESTUDIO" });
    assert.deepEqual(
      ultima(ana, "chat:historico").mensagens.map((m) => m.texto),
      ["oi do estúdio"],
      "o histórico é o da sala aberta",
    );
    assert.ok(salas.get("PATIO").has(ana), "ela continua no Pátio (a chamada não muda)");
  });

  it("joining a room ends outside reading", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const bia = entrar("bia", "ESTUDIO");
    await chat.aoMensagem(ana, { type: "chat:espiar", sala: "ESTUDIO" });

    // Changing rooms ends outside reading: from here on, writing is in the room she entered.
    ana.sala = "ESTUDIO";
    chat.aoEntrar(ana);
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "agora aqui" });

    assert.equal(ultima(bia, "chat:mensagem").mensagem.texto, "agora aqui");
  });

  it("outsiders can also write: everyone in the room and outside readers receive it", async () => {
    const { chat, entrar, visitante } = await montar();
    const ana = entrar("ana", "PATIO");
    const fora = visitante("caio");
    const outro = visitante("duda");
    await chat.aoMensagem(fora, { type: "chat:espiar", sala: "PATIO" });
    await chat.aoMensagem(outro, { type: "chat:espiar", sala: "PATIO" });

    await chat.aoMensagem(fora, { type: "chat:enviar", texto: "oi, falando de fora", idLocal: "l9" });

    const dentro = ultima(ana, "chat:mensagem");
    assert.equal(dentro.mensagem.texto, "oi, falando de fora");
    assert.equal(dentro.mensagem.autor, "caio");
    assert.equal(ultima(fora, "chat:mensagem").idLocal, "l9", "quem mandou reconhece o seu id local");
    assert.equal(ultima(outro, "chat:mensagem").mensagem.texto, "oi, falando de fora");
    assert.equal(ultima(outro, "chat:mensagem").idLocal, undefined);
  });

  it("an outsider pins and deletes their own message — and not anyone else's", async () => {
    const { chat, entrar, visitante } = await montar();
    const ana = entrar("ana", "PATIO");
    const fora = visitante("caio");
    await chat.aoMensagem(fora, { type: "chat:espiar", sala: "PATIO" });
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "da ana" });
    const daAna = ultima(ana, "chat:mensagem").mensagem.id;
    await chat.aoMensagem(fora, { type: "chat:enviar", texto: "do caio" });
    const doCaio = ultima(fora, "chat:mensagem").mensagem.id;

    await chat.aoMensagem(fora, { type: "chat:fixar", id: daAna, fixar: true });
    assert.ok(ultima(ana, "chat:fixacao"), "qualquer um na sala pode fixar");
    await chat.aoMensagem(fora, { type: "chat:apagar", id: daAna });
    assert.ok(ultima(fora, "chat:erro"), "apagar só a própria");
    await chat.aoMensagem(fora, { type: "chat:apagar", id: doCaio });
    assert.equal(ultima(ana, "chat:excluida").mensagem.id, doCaio);
  });

  it("an outsider uploads files and voice through the same file route", async () => {
    const { chat, entrar, visitante } = await montar();
    const ana = entrar("ana", "PATIO");
    const fora = visitante("caio");
    await chat.aoMensagem(fora, { type: "chat:espiar", sala: "PATIO" });
    const server = await subir(chat);
    await enviarArquivo(server, fora, "foto.png", "image/png", Buffer.from("png"));
    assert.equal(ultima(ana, "chat:mensagem").mensagem.autor, "caio");
    assert.equal(ultima(ana, "chat:mensagem").mensagem.arquivo.nome, "foto.png");
    fechar(server);
  });

  it("without peeking or being in the room, they still cannot write", async () => {
    const { chat, entrar, visitante } = await montar();
    entrar("ana", "PATIO");
    const solto = visitante("caio");
    await chat.aoMensagem(solto, { type: "chat:enviar", texto: "intruso" });
    assert.ok(ultima(solto, "chat:erro"));
  });

  it("requesting history for a room they are not peeking at is refused", async () => {
    const { chat, entrar, visitante } = await montar();
    entrar("ana", "PATIO");
    const fora = visitante("caio");
    await chat.aoMensagem(fora, { type: "chat:historico", sala: "PATIO" });
    assert.ok(ultima(fora, "chat:erro"));
    assert.equal(ultima(fora, "chat:historico"), undefined);
  });

  it("stopping the peek, disconnecting or joining the room ends outside reading", async () => {
    const { chat, entrar, visitante } = await montar();
    const ana = entrar("ana", "PATIO");
    const a = visitante("a");
    const b = visitante("b");
    const c = visitante("c");
    for (const f of [a, b, c]) await chat.aoMensagem(f, { type: "chat:espiar", sala: "PATIO" });

    await chat.aoMensagem(a, { type: "chat:parar-de-espiar" });
    chat.aoDesconectar(b);
    c.sala = "PATIO"; // entered the room: her history request, without `sala`, ends the peek
    await chat.aoMensagem(c, { type: "chat:historico" });
    for (const f of [a, b, c]) f.caixa.length = 0;
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "depois" });

    assert.equal(ultima(a, "chat:mensagem"), undefined);
    assert.equal(ultima(b, "chat:mensagem"), undefined);
    assert.equal(ultima(c, "chat:mensagem"), undefined, "c não está mais na lista de fora (e o fake não o põe nos membros)");
  });

  it("pinning and deleting by someone inside also reach the outside reader", async () => {
    const { chat, entrar, visitante } = await montar();
    const ana = entrar("ana", "PATIO");
    const fora = visitante("caio");
    await chat.aoMensagem(fora, { type: "chat:espiar", sala: "PATIO" });
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "x" });
    const id = ultima(ana, "chat:mensagem").mensagem.id;
    await chat.aoMensagem(ana, { type: "chat:fixar", id, fixar: true });
    assert.ok(ultima(fora, "chat:fixacao"));
    await chat.aoMensagem(ana, { type: "chat:apagar", id });
    assert.ok(ultima(fora, "chat:excluida"));
  });
});

describe("deletion", () => {
  it("the sender deletes it for the whole room, including the file and the pin", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const bia = entrar("bia", "PATIO");
    const server = await subir(chat);
    await enviarArquivo(server, ana, "foto.png", "image/png", Buffer.from("png"));
    const message = ultima(ana, "chat:mensagem").mensagem;
    await chat.aoMensagem(ana, { type: "chat:fixar", id: message.id, fixar: true });

    await chat.aoMensagem(ana, { type: "chat:apagar", id: message.id });

    const excluida = ultima(bia, "chat:excluida").mensagem;
    assert.deepEqual(excluida, {
      id: message.id,
      autor: "ana",
      // No account (test socket), the author is just the name.
      autorId: null,
      // Nobody here is a bot: the badge is off.
      autorBot: false,
      criadaEm: message.criadaEm,
      excluidaEm: relogio.agora,
    });
    const baixado = await fetch(new URL(message.arquivo.url, server.url));
    assert.equal(baixado.status, 404);
    await chat.aoMensagem(ana, { type: "chat:historico" });
    const guardada = ultima(ana, "chat:historico").mensagens[0];
    assert.deepEqual(guardada, excluida);
    assert.deepEqual(ultima(ana, "chat:historico").fixados, []);
    fechar(server);
  });

  it("another person cannot delete the message", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const bia = entrar("bia", "PATIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "minha" });
    const id = ultima(ana, "chat:mensagem").mensagem.id;

    await chat.aoMensagem(bia, { type: "chat:apagar", id });

    assert.ok(ultima(bia, "chat:erro"));
    await chat.aoMensagem(ana, { type: "chat:historico" });
    assert.equal(ultima(ana, "chat:historico").mensagens[0].id, id);
  });

  it("does not delete an item from another room", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const caio = entrar("caio", "ESTUDIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "minha" });
    const id = ultima(ana, "chat:mensagem").mensagem.id;
    await chat.aoMensagem(caio, { type: "chat:apagar", id });
    assert.ok(ultima(caio, "chat:erro"));
  });

  // The nickname changes; the message belongs to the account. Without this, anyone who changed
  // their name lost the right to delete what he wrote — and whoever took the old name gained
  // this right.
  it("whoever changed their display name still owns what they wrote", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    ana.conta = { id: "conta-ana" };
    const bia = entrar("bia", "PATIO");
    bia.conta = { id: "conta-bia" };
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "minha" });
    const { id, autorId } = ultima(ana, "chat:mensagem").mensagem;
    assert.equal(autorId, "conta-ana");

    ana.name = "Ana Nova";
    await chat.aoMensagem(ana, { type: "chat:apagar", id });
    assert.equal(ultima(bia, "chat:excluida").mensagem.id, id);

    // Anyone who has another account does not receive the message for using the same name.
    const other = entrar("ana", "PATIO");
    other.conta = { id: "conta-outra" };
    await chat.aoMensagem(other, { type: "chat:enviar", texto: "não é dela" });
    const second = ultima(other, "chat:mensagem").mensagem.id;
    await chat.aoMensagem(ana, { type: "chat:apagar", id: second });
    assert.ok(ultima(ana, "chat:erro"));
  });
});

describe("pinned messages", () => {
  it("anyone in the room can pin, and the whole room is notified", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const bia = entrar("bia", "PATIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "importante" });
    const { id } = ultima(ana, "chat:mensagem").mensagem;

    await chat.aoMensagem(bia, { type: "chat:fixar", id, fixar: true });
    const fixacao = ultima(ana, "chat:fixacao").mensagem;
    assert.equal(fixacao.fixadaPor, "bia");
    assert.ok(fixacao.fixadaEm);

    await chat.aoMensagem(ana, { type: "chat:historico" });
    assert.deepEqual(ultima(ana, "chat:historico").fixados.map((m) => m.id), [id]);

    await chat.aoMensagem(ana, { type: "chat:fixar", id, fixar: false });
    assert.equal(ultima(bia, "chat:fixacao").mensagem.fixadaEm, null);
  });

  it("does not pin an item from another room", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const caio = entrar("caio", "ESTUDIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "meu" });
    const { id } = ultima(ana, "chat:mensagem").mensagem;
    await chat.aoMensagem(caio, { type: "chat:fixar", id, fixar: true });
    assert.equal(ultima(ana, "chat:fixacao"), undefined);
  });
});

describe("expiry", () => {
  it("deletes what has expired, except pinned items, and notifies the room", async () => {
    const { chat, entrar } = await montar({ dias: 7 });
    const ana = entrar("ana", "PATIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "velha" });
    const velha = ultima(ana, "chat:mensagem").mensagem.id;
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "fixada" });
    const fixada = ultima(ana, "chat:mensagem").mensagem.id;
    await chat.aoMensagem(ana, { type: "chat:fixar", id: fixada, fixar: true });

    relogio.agora += 7 * DIA + 1;
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "nova" });
    await chat.limpar();

    assert.deepEqual(ultima(ana, "chat:removidas").ids, [velha]);
    await chat.aoMensagem(ana, { type: "chat:historico" });
    assert.deepEqual(
      ultima(ana, "chat:historico").mensagens.map((m) => m.texto),
      ["fixada", "nova"],
    );
  });

  it("with no expiry configured, nothing expires", async () => {
    const { chat, entrar } = await montar({ dias: null });
    const ana = entrar("ana", "PATIO");
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "para sempre" });
    relogio.agora += 3650 * DIA;
    await chat.limpar();
    await chat.aoMensagem(ana, { type: "chat:historico" });
    assert.equal(ultima(ana, "chat:historico").mensagens.length, 1);
  });
});

describe("room that disappears", () => {
  it("leva o chat inteiro, fixados e arquivos inclusive", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "MINHA");
    const server = await subir(chat);
    await enviarArquivo(server, ana, "foto.png", "image/png", Buffer.from("png"));
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "oi" });
    const { id } = ultima(ana, "chat:mensagem").mensagem;
    await chat.aoMensagem(ana, { type: "chat:fixar", id, fixar: true });

    await chat.aoSalaRemovida("MINHA");

    await chat.aoMensagem(ana, { type: "chat:historico" });
    const historico = ultima(ana, "chat:historico");
    assert.equal(historico.mensagens.length, 0);
    assert.equal(historico.fixados.length, 0);
    assert.deepEqual(await arquivosEmDisco(), []);
    fechar(server);
  });

  it("on startup, deletes the chat of rooms that no longer exist", async () => {
    const rooms = salasFalsas();
    const ana = rooms.entrar("ana", "EFEMERA");
    const { chat } = await montar({ salas: rooms });
    await chat.aoMensagem(ana, { type: "chat:enviar", texto: "oi" });
    rooms.salas.delete("EFEMERA");

    await chat.limparOrfas();

    const volta = rooms.entrar("ana", "EFEMERA");
    await chat.aoMensagem(volta, { type: "chat:historico" });
    assert.equal(ultima(volta, "chat:historico").mensagens.length, 0);
  });
});

describe("files without an owner", () => {
  it("on startup, deletes from storage whatever no item references", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const server = await subir(chat);
    await enviarArquivo(server, ana, "fica.txt", "text/plain", Buffer.from("x"));
    fechar(server);
    const [referenciado] = await arquivosEmDisco();
    // Leftovers from a changed database, and half an upload from a drop.
    await writeFile(join(pasta, "arquivos", "11111111-1111-4111-8111-111111111111"), "órfão");
    await writeFile(join(pasta, "arquivos", "22222222-2222-4222-8222-222222222222.parcial"), "meio");

    await chat.limparOrfas();

    assert.deepEqual(await readdir(join(pasta, "arquivos")), [referenciado]);
  });
});

describe("files", () => {
  let server;
  beforeEach(() => fechar(server));
  after(() => fechar(server));

  it("uploads, announces in the room and downloads through the signed URL", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    const bia = entrar("bia", "PATIO");
    server = await subir(chat);

    const resposta = await enviarArquivo(server, ana, "nota 1.ogg", "audio/ogg", Buffer.from("som"), "voz");
    assert.equal(resposta.status, 201);
    const { mensagem } = ultima(bia, "chat:mensagem");
    assert.equal(mensagem.tipo, "voz");
    assert.equal(mensagem.arquivo.nome, "nota 1.ogg");
    assert.equal(mensagem.arquivo.tamanho, 3);

    const baixado = await fetch(new URL(mensagem.arquivo.url, server.url));
    assert.equal(baixado.status, 200);
    assert.equal(await baixado.text(), "som");
    assert.equal(baixado.headers.get("content-type"), "audio/ogg");
    assert.equal(baixado.headers.get("x-content-type-options"), "nosniff");
  });

  it("audio that arrives without a type gets it from the extension and plays in the app", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    server = await subir(chat);
    await enviarArquivo(server, ana, "musica.mp3", "", Buffer.from("ID3"));
    const { mensagem } = ultima(ana, "chat:mensagem");
    assert.equal(mensagem.arquivo.mime, "audio/mpeg");
    const resposta = await fetch(new URL(mensagem.arquivo.url, server.url));
    assert.equal(resposta.headers.get("content-type"), "audio/mpeg");
    assert.match(resposta.headers.get("content-disposition"), /^inline/);
  });

  it("serves ranges: that is what allows seeking within audio and video", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    server = await subir(chat);
    await enviarArquivo(server, ana, "voz.webm", "audio/webm", Buffer.from("0123456789"), "voz");
    const url = new URL(ultima(ana, "chat:mensagem").mensagem.arquivo.url, server.url);
    const trecho = (faixa) => fetch(url, { headers: { Range: faixa } });

    const meio = await trecho("bytes=2-5");
    assert.equal(meio.status, 206);
    assert.equal(meio.headers.get("content-range"), "bytes 2-5/10");
    assert.equal(meio.headers.get("accept-ranges"), "bytes");
    assert.equal(await meio.text(), "2345");
    assert.equal(await (await trecho("bytes=7-")).text(), "789");
    assert.equal(await (await trecho("bytes=-3")).text(), "789");
    // End beyond the file is cut off at the end, as the browser expects.
    assert.equal(await (await trecho("bytes=8-99")).text(), "89");
    const fora = await trecho("bytes=50-");
    assert.equal(fora.status, 416);
    assert.equal(fora.headers.get("content-range"), "bytes */10");
    const inteiro = await fetch(url);
    assert.equal(inteiro.status, 200);
    assert.equal(inteiro.headers.get("accept-ranges"), "bytes");
  });

  it("without a token from someone in the room, it does not upload", async () => {
    const { chat } = await montar();
    server = await subir(chat);
    const intruso = { token: "inventado" };
    const resposta = await enviarArquivo(server, intruso, "a.txt", "text/plain", Buffer.from("x"));
    assert.equal(resposta.status, 401);
    assert.deepEqual(await arquivosEmDisco(), []);
  });

  it("above the limit it is refused and nothing stays on disk", async () => {
    const { chat, entrar } = await montar({ maxMb: 1 });
    const ana = entrar("ana", "PATIO");
    server = await subir(chat);
    const large = Buffer.alloc(1024 * 1024 + 1);
    const resposta = await enviarArquivo(server, ana, "g.bin", "application/octet-stream", large);
    assert.equal(resposta.status, 413);
    assert.deepEqual(await arquivosEmDisco(), []);
    assert.equal(ultima(ana, "chat:mensagem"), undefined);
  });

  it("a tampered URL does not download", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    server = await subir(chat);
    await enviarArquivo(server, ana, "a.txt", "text/plain", Buffer.from("x"));
    const url = new URL(ultima(ana, "chat:mensagem").mensagem.arquivo.url, server.url);
    url.searchParams.set("sig", "0".repeat(64));
    assert.equal((await fetch(url)).status, 403);
  });

  it("SVG and unknown types are served as downloads, never on the page", async () => {
    const { chat, entrar } = await montar();
    const ana = entrar("ana", "PATIO");
    server = await subir(chat);
    await enviarArquivo(server, ana, "x.svg", "image/svg+xml", Buffer.from("<svg/>"));
    const url = new URL(ultima(ana, "chat:mensagem").mensagem.arquivo.url, server.url);
    const resposta = await fetch(url);
    assert.match(resposta.headers.get("content-disposition"), /^attachment/);
    assert.equal(resposta.headers.get("content-type"), "application/octet-stream");
  });
});

// ---------------------------------------------------------------------------

/**
 * close() alone waits for keep-alive fetch connections, which do not terminate.
 */
function fechar(server) {
  server?.closeAllConnections();
  server?.close();
}

function subir(chat) {
  return new Promise((resolve) => {
    const server = http.createServer(async (pedido, resposta) => {
      if (!(await chat.aoHttp(pedido, resposta))) resposta.writeHead(404).end();
    });
    server.listen(0, "127.0.0.1", () => {
      server.url = `http://127.0.0.1:${server.address().port}`;
      resolve(server);
    });
  });
}

function enviarArquivo(server, socket, name, mime, body, tipo = "arquivo") {
  return fetch(`${server.url}/chat/arquivos`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${socket.token}`,
      // Vazio simula o arquivo que o sistema entrega sem tipo.
      "Content-Type": mime || "application/octet-stream",
      "X-Vertice-Nome": encodeURIComponent(name),
      "X-Vertice-Tipo": tipo,
    },
    body: body,
  });
}

async function arquivosEmDisco() {
  try {
    return (await readdir(join(pasta, "arquivos"))).filter((n) => !n.endsWith(".parcial"));
  } catch {
    return [];
  }
}

after(() => rm(pasta, { recursive: true, force: true }));
