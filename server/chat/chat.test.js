// The entire chat through its public interface: just what server.js uses. The door of the
// rooms is false, the database is SQLite in memory and the files go to a temporary folder —
// nothing here depends on the rest of the server.
import { strict as assert } from "node:assert";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { join as joinPath } from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { createChat } from "./index.js";

const DAY = 24 * 60 * 60 * 1000;

/**
 * Memory rooms: sockets are objects that store what they received.
 */
function fakeRooms() {
  const rooms = new Map();
  const protectedRooms = new Set();
  const guests = new Set();
  const port = {
    isRoomProtected: (code) => protectedRooms.has(code),
    roomOf: (socket) => socket.sala ?? null,
    members: (code) => [...(rooms.get(code) ?? [])],
    send: (socket, message) => socket.caixa.push(message),
    socketByToken: (token) =>
      [...rooms.values(), guests].flatMap((s) => [...s]).find((s) => s.token === token) ?? null,
    existingRooms: () => [...rooms.keys()],
  };
  const joinRoom = (name, room) => {
    const socket = { name: name, sala: room, token: `token-${name}`, caixa: [] };
    if (!rooms.has(room)) rooms.set(room, new Set());
    rooms.get(room).add(socket);
    return socket;
  };
  // Who hasn't entered any room, but is logged in and has a name.
  const guest = (name) => {
    const socket = { name: name, sala: null, token: `token-${name}`, caixa: [] };
    guests.add(socket);
    return socket;
  };
  return { port: port, join: joinRoom, roomMap: rooms, protectedRooms: protectedRooms, guest: guest };
}

const last = (socket, kind) =>
  [...socket.caixa].reverse().find((message) => message.type === kind);

let folder;
let clock;
const openChats = [];

// With this variable, the same suite runs against Postgres — this is what proves that the
// queries are worth the same in both banks. Without it, SQLite in memory.
const POSTGRES = process.env.VERTICE_TESTE_DATABASE_URL;
// The DELETE tests drop the table in each case. In a real database this would destroy the
// production conversation — has already happened. It only runs on a "…_test" bench.
if (POSTGRES && !/_teste$/.test(new URL(POSTGRES).pathname.slice(1)))
  throw new Error(
    `VERTICE_TESTE_DATABASE_URL precisa apontar para um banco terminado em "_teste" (recebido: ${new URL(POSTGRES).pathname.slice(1)}). Os testes apagam a tabela.`,
  );

async function emptyPostgres() {
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: POSTGRES });
  await client.connect();
  await client.query("delete from mensagens").catch(() => {}); // 1st time: table does not exist yet
  await client.end();
}

async function setup({ days = null, maxMb = 1, rooms = fakeRooms(), fetchPreview = null } = {}) {
  folder = await mkdtemp(joinPath(tmpdir(), "vertice-chat-"));
  clock = { now: 1_000_000_000_000 };
  if (POSTGRES) await emptyPostgres();
  const chat = await createChat({
    rooms: rooms.port,
    dataDir: folder,
    databaseUrl: POSTGRES,
    databaseFile: ":memory:",
    days,
    maxMb,
    fetchPreview,
    now: () => clock.now,
  });
  openChats.push(chat);
  return { chat, ...rooms };
}

after(async () => {
  for (const chat of openChats) await chat.close();
});

describe("messages", () => {
  it("whoever is in the room writes and everyone in the room receives it", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const bia = joinRoom("bia", "PATIO");
    const outside = joinRoom("caio", "ESTUDIO");

    await chat.onMessage(ana, { type: "chat:enviar", texto: "oi", idLocal: "l1" });

    const received = last(bia, "chat:mensagem");
    assert.equal(received.mensagem.texto, "oi");
    assert.equal(received.mensagem.autor, "ana");
    assert.equal(last(ana, "chat:mensagem").idLocal, "l1");
    assert.equal(last(outside, "chat:mensagem"), undefined);
  });

  it("outside a room, no one writes", async () => {
    const { chat } = await setup();
    const loose = { name: "x", sala: null, caixa: [] };
    await chat.onMessage(loose, { type: "chat:enviar", texto: "oi" });
    assert.ok(last(loose, "chat:erro"));
  });

  it("empty or oversized text is rejected", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    await chat.onMessage(ana, { type: "chat:enviar", texto: "   " });
    await chat.onMessage(ana, { type: "chat:enviar", texto: "a".repeat(5000) });
    assert.equal(last(ana, "chat:mensagem"), undefined);
  });

  it("history is only from the room itself, from oldest to newest", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const caio = joinRoom("caio", "ESTUDIO");
    for (const text of ["um", "dois"]) {
      clock.now += 1000;
      await chat.onMessage(ana, { type: "chat:enviar", texto: text });
    }
    await chat.onMessage(caio, { type: "chat:enviar", texto: "outra sala" });

    await chat.onMessage(ana, { type: "chat:historico" });
    const history = last(ana, "chat:historico");
    assert.deepEqual(history.mensagens.map((m) => m.texto), ["um", "dois"]);
    assert.equal(history.temMais, false);
  });

  it("paginates history backwards", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    for (let i = 0; i < 120; i += 1) {
      clock.now += 1000;
      await chat.onMessage(ana, { type: "chat:enviar", texto: `m${i}` });
    }
    await chat.onMessage(ana, { type: "chat:historico" });
    const first = last(ana, "chat:historico");
    assert.equal(first.mensagens.length, 100);
    assert.equal(first.temMais, true);
    assert.equal(first.mensagens.at(-1).texto, "m119");

    await chat.onMessage(ana, {
      type: "chat:historico",
      antesDe: first.mensagens[0].criadaEm,
    });
    const second = last(ana, "chat:historico");
    assert.equal(second.mensagens.length, 20);
    assert.equal(second.temMais, false);
  });
});

describe("link previews", () => {
  const fakePreview = (requests) => async (url) => {
    requests.push(url);
    return { url, titulo: "Título da página", descricao: null, imagem: null, site: "exemplo.com" };
  };
  const waitForPreview = async (socket) => {
    for (let i = 0; i < 50 && !last(socket, "chat:previa"); i++) await new Promise((r) => setTimeout(r, 10));
    return last(socket, "chat:previa");
  };

  it("fetches the link preview, notifies the room and saves it in history", async () => {
    const requests = [];
    const { chat, join: joinRoom } = await setup({ fetchPreview: fakePreview(requests) });
    const ana = joinRoom("ana", "PATIO");
    const bia = joinRoom("bia", "PATIO");
    await chat.onMessage(ana, { type: "chat:enviar", texto: "olha https://exemplo.com/artigo." });
    const notice = await waitForPreview(bia);
    assert.equal(notice.previa.titulo, "Título da página");
    assert.deepEqual(requests, ["https://exemplo.com/artigo"]);
    await chat.onMessage(bia, { type: "chat:historico" });
    assert.equal(last(bia, "chat:historico").mensagens[0].previa.site, "exemplo.com");
  });

  it("YouTube (which has its own player) and links inside code are not fetched", async () => {
    const requests = [];
    const { chat, join: joinRoom } = await setup({ fetchPreview: fakePreview(requests) });
    const ana = joinRoom("ana", "PATIO");
    await chat.onMessage(ana, { type: "chat:enviar", texto: "https://youtu.be/dQw4w9WgXcQ" });
    await chat.onMessage(ana, { type: "chat:enviar", texto: "```\nhttps://interno.local/x\n```" });
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(requests, []);
  });

  it("without a preview fetcher (previews off), nothing is fetched", async () => {
    const { chat, join: joinRoom } = await setup({ fetchPreview: null });
    const ana = joinRoom("ana", "PATIO");
    await chat.onMessage(ana, { type: "chat:enviar", texto: "https://exemplo.com" });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(last(ana, "chat:previa"), undefined);
  });
});

describe("chat without joining the call", () => {
  it("an outsider reads the history of a room without a password", async () => {
    const { chat, join: joinRoom, guest: guest } = await setup();
    const ana = joinRoom("ana", "PATIO");
    await chat.onMessage(ana, { type: "chat:enviar", texto: "oi para quem chegar" });
    const outside = guest("caio");

    await chat.onMessage(outside, { type: "chat:espiar", sala: "patio" });

    const history = last(outside, "chat:historico");
    assert.equal(history.sala, "PATIO");
    assert.deepEqual(history.mensagens.map((m) => m.texto), ["oi para quem chegar"]);
  });

  it("and receives, live, whatever is said afterwards", async () => {
    const { chat, join: joinRoom, guest: guest } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const outside = guest("caio");
    await chat.onMessage(outside, { type: "chat:espiar", sala: "PATIO" });

    await chat.onMessage(ana, { type: "chat:enviar", texto: "agora sim" });

    assert.equal(last(outside, "chat:mensagem").mensagem.texto, "agora sim");
  });

  it("password-protected room: refuses, as it does today — nothing leaks", async () => {
    const { chat, join: joinRoom, guest: guest, protectedRooms } = await setup();
    const ana = joinRoom("ana", "COFRE");
    protectedRooms.add("COFRE");
    await chat.onMessage(ana, { type: "chat:enviar", texto: "segredo" });
    const outside = guest("caio");

    await chat.onMessage(outside, { type: "chat:espiar", sala: "COFRE" });
    await chat.onMessage(ana, { type: "chat:enviar", texto: "outro segredo" });

    assert.ok(last(outside, "chat:erro"));
    assert.equal(last(outside, "chat:historico"), undefined);
    assert.equal(last(outside, "chat:mensagem"), undefined);
  });

  it("room that does not exist: refuses", async () => {
    const { chat, guest: guest } = await setup();
    const outside = guest("caio");
    await chat.onMessage(outside, { type: "chat:espiar", sala: "NADA" });
    assert.ok(last(outside, "chat:erro"));
  });

  // The case that went wrong: on a call, opening the chat from another room and write. The
  // chat that is on the screen counts, not the room the person is in.
  it("someone in one room who opens another room's chat writes in the open room", async () => {
    const { chat, join: joinRoom, roomMap: rooms } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const caio = joinRoom("caio", "PATIO");
    const bia = joinRoom("bia", "ESTUDIO");

    await chat.onMessage(ana, { type: "chat:espiar", sala: "ESTUDIO" });
    await chat.onMessage(ana, { type: "chat:enviar", texto: "oi do estúdio", idLocal: "l7" });

    assert.equal(last(bia, "chat:mensagem").mensagem.texto, "oi do estúdio");
    assert.equal(last(ana, "chat:mensagem").idLocal, "l7");
    // Nothing went to the Courtyard, where she actually is.
    assert.equal(last(caio, "chat:mensagem"), undefined);
    await chat.onMessage(ana, { type: "chat:historico", sala: "ESTUDIO" });
    assert.deepEqual(
      last(ana, "chat:historico").mensagens.map((m) => m.texto),
      ["oi do estúdio"],
      "the history is the open room's",
    );
    assert.ok(rooms.get("PATIO").has(ana), "ela continua no Pátio (a chamada não muda)");
  });

  it("joining a room ends outside reading", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const bia = joinRoom("bia", "ESTUDIO");
    await chat.onMessage(ana, { type: "chat:espiar", sala: "ESTUDIO" });

    // Changing rooms ends outside reading: from here on, writing is in the room she entered.
    ana.sala = "ESTUDIO";
    chat.onJoin(ana);
    await chat.onMessage(ana, { type: "chat:enviar", texto: "agora aqui" });

    assert.equal(last(bia, "chat:mensagem").mensagem.texto, "agora aqui");
  });

  it("outsiders can also write: everyone in the room and outside readers receive it", async () => {
    const { chat, join: joinRoom, guest: guest } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const outside = guest("caio");
    const otherGuest = guest("duda");
    await chat.onMessage(outside, { type: "chat:espiar", sala: "PATIO" });
    await chat.onMessage(otherGuest, { type: "chat:espiar", sala: "PATIO" });

    await chat.onMessage(outside, { type: "chat:enviar", texto: "oi, falando de fora", idLocal: "l9" });

    const inside = last(ana, "chat:mensagem");
    assert.equal(inside.mensagem.texto, "oi, falando de fora");
    assert.equal(inside.mensagem.autor, "caio");
    assert.equal(last(outside, "chat:mensagem").idLocal, "l9", "quem mandou reconhece o seu id local");
    assert.equal(last(otherGuest, "chat:mensagem").mensagem.texto, "oi, falando de fora");
    assert.equal(last(otherGuest, "chat:mensagem").idLocal, undefined);
  });

  it("an outsider pins and deletes their own message — and not anyone else's", async () => {
    const { chat, join: joinRoom, guest: guest } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const outside = guest("caio");
    await chat.onMessage(outside, { type: "chat:espiar", sala: "PATIO" });
    await chat.onMessage(ana, { type: "chat:enviar", texto: "da ana" });
    const fromAna = last(ana, "chat:mensagem").mensagem.id;
    await chat.onMessage(outside, { type: "chat:enviar", texto: "do caio" });
    const fromCaio = last(outside, "chat:mensagem").mensagem.id;

    await chat.onMessage(outside, { type: "chat:fixar", id: fromAna, fixar: true });
    assert.ok(last(ana, "chat:fixacao"), "qualquer um na sala pode fixar");
    await chat.onMessage(outside, { type: "chat:apagar", id: fromAna });
    assert.ok(last(outside, "chat:erro"), "apagar só a própria");
    await chat.onMessage(outside, { type: "chat:apagar", id: fromCaio });
    assert.equal(last(ana, "chat:excluida").mensagem.id, fromCaio);
  });

  it("an outsider uploads files and voice through the same file route", async () => {
    const { chat, join: joinRoom, guest: guest } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const outside = guest("caio");
    await chat.onMessage(outside, { type: "chat:espiar", sala: "PATIO" });
    const server = await startServer(chat);
    await uploadFile(server, outside, "foto.png", "image/png", Buffer.from("png"));
    assert.equal(last(ana, "chat:mensagem").mensagem.autor, "caio");
    assert.equal(last(ana, "chat:mensagem").mensagem.arquivo.nome, "foto.png");
    close(server);
  });

  it("without peeking or being in the room, they still cannot write", async () => {
    const { chat, join: joinRoom, guest: guest } = await setup();
    joinRoom("ana", "PATIO");
    const loose = guest("caio");
    await chat.onMessage(loose, { type: "chat:enviar", texto: "intruso" });
    assert.ok(last(loose, "chat:erro"));
  });

  it("requesting history for a room they are not peeking at is refused", async () => {
    const { chat, join: joinRoom, guest: guest } = await setup();
    joinRoom("ana", "PATIO");
    const outside = guest("caio");
    await chat.onMessage(outside, { type: "chat:historico", sala: "PATIO" });
    assert.ok(last(outside, "chat:erro"));
    assert.equal(last(outside, "chat:historico"), undefined);
  });

  it("stopping the peek, disconnecting or joining the room ends outside reading", async () => {
    const { chat, join: joinRoom, guest: guest } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const a = guest("a");
    const b = guest("b");
    const c = guest("c");
    for (const f of [a, b, c]) await chat.onMessage(f, { type: "chat:espiar", sala: "PATIO" });

    await chat.onMessage(a, { type: "chat:parar-de-espiar" });
    chat.onDisconnect(b);
    c.sala = "PATIO"; // entered the room: her history request, without `sala`, ends the peek
    await chat.onMessage(c, { type: "chat:historico" });
    for (const f of [a, b, c]) f.caixa.length = 0;
    await chat.onMessage(ana, { type: "chat:enviar", texto: "depois" });

    assert.equal(last(a, "chat:mensagem"), undefined);
    assert.equal(last(b, "chat:mensagem"), undefined);
    assert.equal(last(c, "chat:mensagem"), undefined, "c não está mais na lista de fora (e o fake não o põe nos membros)");
  });

  it("pinning and deleting by someone inside also reach the outside reader", async () => {
    const { chat, join: joinRoom, guest: guest } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const outside = guest("caio");
    await chat.onMessage(outside, { type: "chat:espiar", sala: "PATIO" });
    await chat.onMessage(ana, { type: "chat:enviar", texto: "x" });
    const id = last(ana, "chat:mensagem").mensagem.id;
    await chat.onMessage(ana, { type: "chat:fixar", id, fixar: true });
    assert.ok(last(outside, "chat:fixacao"));
    await chat.onMessage(ana, { type: "chat:apagar", id });
    assert.ok(last(outside, "chat:excluida"));
  });
});

describe("deletion", () => {
  it("the sender deletes it for the whole room, including the file and the pin", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const bia = joinRoom("bia", "PATIO");
    const server = await startServer(chat);
    await uploadFile(server, ana, "foto.png", "image/png", Buffer.from("png"));
    const message = last(ana, "chat:mensagem").mensagem;
    await chat.onMessage(ana, { type: "chat:fixar", id: message.id, fixar: true });

    await chat.onMessage(ana, { type: "chat:apagar", id: message.id });

    const deleted = last(bia, "chat:excluida").mensagem;
    assert.deepEqual(deleted, {
      id: message.id,
      autor: "ana",
      // No account (test socket), the author is just the name.
      autorId: null,
      // Nobody here is a bot: the badge is off.
      autorBot: false,
      criadaEm: message.criadaEm,
      excluidaEm: clock.now,
    });
    const downloaded = await fetch(new URL(message.arquivo.url, server.url));
    assert.equal(downloaded.status, 404);
    await chat.onMessage(ana, { type: "chat:historico" });
    const stored = last(ana, "chat:historico").mensagens[0];
    assert.deepEqual(stored, deleted);
    assert.deepEqual(last(ana, "chat:historico").fixados, []);
    close(server);
  });

  it("another person cannot delete the message", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const bia = joinRoom("bia", "PATIO");
    await chat.onMessage(ana, { type: "chat:enviar", texto: "minha" });
    const id = last(ana, "chat:mensagem").mensagem.id;

    await chat.onMessage(bia, { type: "chat:apagar", id });

    assert.ok(last(bia, "chat:erro"));
    await chat.onMessage(ana, { type: "chat:historico" });
    assert.equal(last(ana, "chat:historico").mensagens[0].id, id);
  });

  it("does not delete an item from another room", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const caio = joinRoom("caio", "ESTUDIO");
    await chat.onMessage(ana, { type: "chat:enviar", texto: "minha" });
    const id = last(ana, "chat:mensagem").mensagem.id;
    await chat.onMessage(caio, { type: "chat:apagar", id });
    assert.ok(last(caio, "chat:erro"));
  });

  // The nickname changes; the message belongs to the account. Without this, anyone who changed
  // their name lost the right to delete what he wrote — and whoever took the old name gained
  // this right.
  it("whoever changed their display name still owns what they wrote", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    ana.conta = { id: "conta-ana" };
    const bia = joinRoom("bia", "PATIO");
    bia.conta = { id: "conta-bia" };
    await chat.onMessage(ana, { type: "chat:enviar", texto: "minha" });
    const { id, autorId } = last(ana, "chat:mensagem").mensagem;
    assert.equal(autorId, "conta-ana");

    ana.name = "Ana Nova";
    await chat.onMessage(ana, { type: "chat:apagar", id });
    assert.equal(last(bia, "chat:excluida").mensagem.id, id);

    // Anyone who has another account does not receive the message for using the same name.
    const other = joinRoom("ana", "PATIO");
    other.conta = { id: "conta-outra" };
    await chat.onMessage(other, { type: "chat:enviar", texto: "não é dela" });
    const second = last(other, "chat:mensagem").mensagem.id;
    await chat.onMessage(ana, { type: "chat:apagar", id: second });
    assert.ok(last(ana, "chat:erro"));
  });
});

describe("pinned messages", () => {
  it("anyone in the room can pin, and the whole room is notified", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const bia = joinRoom("bia", "PATIO");
    await chat.onMessage(ana, { type: "chat:enviar", texto: "importante" });
    const { id } = last(ana, "chat:mensagem").mensagem;

    await chat.onMessage(bia, { type: "chat:fixar", id, fixar: true });
    const pinEvent = last(ana, "chat:fixacao").mensagem;
    assert.equal(pinEvent.fixadaPor, "bia");
    assert.ok(pinEvent.fixadaEm);

    await chat.onMessage(ana, { type: "chat:historico" });
    assert.deepEqual(last(ana, "chat:historico").fixados.map((m) => m.id), [id]);

    await chat.onMessage(ana, { type: "chat:fixar", id, fixar: false });
    assert.equal(last(bia, "chat:fixacao").mensagem.fixadaEm, null);
  });

  it("does not pin an item from another room", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const caio = joinRoom("caio", "ESTUDIO");
    await chat.onMessage(ana, { type: "chat:enviar", texto: "meu" });
    const { id } = last(ana, "chat:mensagem").mensagem;
    await chat.onMessage(caio, { type: "chat:fixar", id, fixar: true });
    assert.equal(last(ana, "chat:fixacao"), undefined);
  });
});

describe("expiry", () => {
  it("deletes what has expired, except pinned items, and notifies the room", async () => {
    const { chat, join: joinRoom } = await setup({ days: 7 });
    const ana = joinRoom("ana", "PATIO");
    await chat.onMessage(ana, { type: "chat:enviar", texto: "velha" });
    const oldMessage = last(ana, "chat:mensagem").mensagem.id;
    await chat.onMessage(ana, { type: "chat:enviar", texto: "fixada" });
    const pinnedMessage = last(ana, "chat:mensagem").mensagem.id;
    await chat.onMessage(ana, { type: "chat:fixar", id: pinnedMessage, fixar: true });

    clock.now += 7 * DAY + 1;
    await chat.onMessage(ana, { type: "chat:enviar", texto: "nova" });
    await chat.clean();

    assert.deepEqual(last(ana, "chat:removidas").ids, [oldMessage]);
    await chat.onMessage(ana, { type: "chat:historico" });
    assert.deepEqual(
      last(ana, "chat:historico").mensagens.map((m) => m.texto),
      ["fixada", "nova"],
    );
  });

  it("with no expiry configured, nothing expires", async () => {
    const { chat, join: joinRoom } = await setup({ days: null });
    const ana = joinRoom("ana", "PATIO");
    await chat.onMessage(ana, { type: "chat:enviar", texto: "para sempre" });
    clock.now += 3650 * DAY;
    await chat.clean();
    await chat.onMessage(ana, { type: "chat:historico" });
    assert.equal(last(ana, "chat:historico").mensagens.length, 1);
  });
});

describe("room that disappears", () => {
  it("leva o chat inteiro, fixados e arquivos inclusive", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "MINHA");
    const server = await startServer(chat);
    await uploadFile(server, ana, "foto.png", "image/png", Buffer.from("png"));
    await chat.onMessage(ana, { type: "chat:enviar", texto: "oi" });
    const { id } = last(ana, "chat:mensagem").mensagem;
    await chat.onMessage(ana, { type: "chat:fixar", id, fixar: true });

    await chat.onRoomRemoved("MINHA");

    await chat.onMessage(ana, { type: "chat:historico" });
    const history = last(ana, "chat:historico");
    assert.equal(history.mensagens.length, 0);
    assert.equal(history.fixados.length, 0);
    assert.deepEqual(await filesOnDisk(), []);
    close(server);
  });

  it("on startup, deletes the chat of rooms that no longer exist", async () => {
    const rooms = fakeRooms();
    const ana = rooms.join("ana", "EFEMERA");
    const { chat } = await setup({ rooms: rooms });
    await chat.onMessage(ana, { type: "chat:enviar", texto: "oi" });
    rooms.roomMap.delete("EFEMERA");

    await chat.cleanOrphans();

    const returns = rooms.join("ana", "EFEMERA");
    await chat.onMessage(returns, { type: "chat:historico" });
    assert.equal(last(returns, "chat:historico").mensagens.length, 0);
  });
});

describe("files without an owner", () => {
  it("on startup, deletes from storage whatever no item references", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const server = await startServer(chat);
    await uploadFile(server, ana, "fica.txt", "text/plain", Buffer.from("x"));
    close(server);
    const [referenced] = await filesOnDisk();
    // Leftovers from a changed database, and half an upload from a drop.
    await writeFile(joinPath(folder, "arquivos", "11111111-1111-4111-8111-111111111111"), "órfão");
    await writeFile(joinPath(folder, "arquivos", "22222222-2222-4222-8222-222222222222.parcial"), "meio");

    await chat.cleanOrphans();

    assert.deepEqual(await readdir(joinPath(folder, "arquivos")), [referenced]);
  });
});

describe("files", () => {
  let server;
  beforeEach(() => close(server));
  after(() => close(server));

  it("uploads, announces in the room and downloads through the signed URL", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const bia = joinRoom("bia", "PATIO");
    server = await startServer(chat);

    const response = await uploadFile(server, ana, "nota 1.ogg", "audio/ogg", Buffer.from("som"), "voz");
    assert.equal(response.status, 201);
    const { mensagem: chatMessage } = last(bia, "chat:mensagem");
    assert.equal(chatMessage.tipo, "voz");
    assert.equal(chatMessage.arquivo.nome, "nota 1.ogg");
    assert.equal(chatMessage.arquivo.tamanho, 3);

    const downloaded = await fetch(new URL(chatMessage.arquivo.url, server.url));
    assert.equal(downloaded.status, 200);
    assert.equal(await downloaded.text(), "som");
    assert.equal(downloaded.headers.get("content-type"), "audio/ogg");
    assert.equal(downloaded.headers.get("x-content-type-options"), "nosniff");
  });

  it("audio that arrives without a type gets it from the extension and plays in the app", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    server = await startServer(chat);
    await uploadFile(server, ana, "musica.mp3", "", Buffer.from("ID3"));
    const { mensagem: chatMessage } = last(ana, "chat:mensagem");
    assert.equal(chatMessage.arquivo.mime, "audio/mpeg");
    const response = await fetch(new URL(chatMessage.arquivo.url, server.url));
    assert.equal(response.headers.get("content-type"), "audio/mpeg");
    assert.match(response.headers.get("content-disposition"), /^inline/);
  });

  it("serves ranges: that is what allows seeking within audio and video", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    server = await startServer(chat);
    await uploadFile(server, ana, "voz.webm", "audio/webm", Buffer.from("0123456789"), "voz");
    const url = new URL(last(ana, "chat:mensagem").mensagem.arquivo.url, server.url);
    const rangeRequest = (range) => fetch(url, { headers: { Range: range } });

    const middle = await rangeRequest("bytes=2-5");
    assert.equal(middle.status, 206);
    assert.equal(middle.headers.get("content-range"), "bytes 2-5/10");
    assert.equal(middle.headers.get("accept-ranges"), "bytes");
    assert.equal(await middle.text(), "2345");
    assert.equal(await (await rangeRequest("bytes=7-")).text(), "789");
    assert.equal(await (await rangeRequest("bytes=-3")).text(), "789");
    // End beyond the file is cut off at the end, as the browser expects.
    assert.equal(await (await rangeRequest("bytes=8-99")).text(), "89");
    const outside = await rangeRequest("bytes=50-");
    assert.equal(outside.status, 416);
    assert.equal(outside.headers.get("content-range"), "bytes */10");
    const full = await fetch(url);
    assert.equal(full.status, 200);
    assert.equal(full.headers.get("accept-ranges"), "bytes");
  });

  it("without a token from someone in the room, it does not upload", async () => {
    const { chat } = await setup();
    server = await startServer(chat);
    const intruder = { token: "inventado" };
    const response = await uploadFile(server, intruder, "a.txt", "text/plain", Buffer.from("x"));
    assert.equal(response.status, 401);
    assert.deepEqual(await filesOnDisk(), []);
  });

  it("above the limit it is refused and nothing stays on disk", async () => {
    const { chat, join: joinRoom } = await setup({ maxMb: 1 });
    const ana = joinRoom("ana", "PATIO");
    server = await startServer(chat);
    const large = Buffer.alloc(1024 * 1024 + 1);
    const response = await uploadFile(server, ana, "g.bin", "application/octet-stream", large);
    assert.equal(response.status, 413);
    assert.deepEqual(await filesOnDisk(), []);
    assert.equal(last(ana, "chat:mensagem"), undefined);
  });

  it("a tampered URL does not download", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    server = await startServer(chat);
    await uploadFile(server, ana, "a.txt", "text/plain", Buffer.from("x"));
    const url = new URL(last(ana, "chat:mensagem").mensagem.arquivo.url, server.url);
    url.searchParams.set("sig", "0".repeat(64));
    assert.equal((await fetch(url)).status, 403);
  });

  it("SVG and unknown types are served as downloads, never on the page", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    server = await startServer(chat);
    await uploadFile(server, ana, "x.svg", "image/svg+xml", Buffer.from("<svg/>"));
    const url = new URL(last(ana, "chat:mensagem").mensagem.arquivo.url, server.url);
    const response = await fetch(url);
    assert.match(response.headers.get("content-disposition"), /^attachment/);
    assert.equal(response.headers.get("content-type"), "application/octet-stream");
  });
});

// ---------------------------------------------------------------------------

/**
 * close() alone waits for keep-alive fetch connections, which do not terminate.
 */
function close(server) {
  server?.closeAllConnections();
  server?.close();
}

function startServer(chat) {
  return new Promise((resolve) => {
    const server = http.createServer(async (request, response) => {
      if (!(await chat.onHttp(request, response))) response.writeHead(404).end();
    });
    server.listen(0, "127.0.0.1", () => {
      server.url = `http://127.0.0.1:${server.address().port}`;
      resolve(server);
    });
  });
}

function uploadFile(server, socket, name, mime, body, kind = "arquivo") {
  return fetch(`${server.url}/chat/arquivos`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${socket.token}`,
      // Vazio simula o arquivo que o sistema entrega sem tipo.
      "Content-Type": mime || "application/octet-stream",
      "X-Vertice-Nome": encodeURIComponent(name),
      "X-Vertice-Tipo": kind,
    },
    body: body,
  });
}

async function filesOnDisk() {
  try {
    return (await readdir(joinPath(folder, "arquivos"))).filter((n) => !n.endsWith(".parcial"));
  } catch {
    return [];
  }
}

after(() => rm(folder, { recursive: true, force: true }));
