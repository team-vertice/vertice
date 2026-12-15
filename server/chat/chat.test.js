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
    roomOf: (socket) => socket.room ?? null,
    members: (code) => [...(rooms.get(code) ?? [])],
    send: (socket, message) => socket.inbox.push(message),
    socketByToken: (token) =>
      [...rooms.values(), guests].flatMap((s) => [...s]).find((s) => s.token === token) ?? null,
    existingRooms: () => [...rooms.keys()],
  };
  const joinRoom = (name, room) => {
    const socket = { name: name, room: room, token: `token-${name}`, inbox: [] };
    if (!rooms.has(room)) rooms.set(room, new Set());
    rooms.get(room).add(socket);
    return socket;
  };
  // Who hasn't entered any room, but is logged in and has a name.
  const guest = (name) => {
    const socket = { name: name, room: null, token: `token-${name}`, inbox: [] };
    guests.add(socket);
    return socket;
  };
  return { port: port, join: joinRoom, roomMap: rooms, protectedRooms: protectedRooms, guest: guest };
}

const last = (socket, kind) =>
  [...socket.inbox].reverse().find((message) => message.type === kind);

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
    `VERTICE_TESTE_DATABASE_URL must point to a database ending in "_teste" (received: ${new URL(POSTGRES).pathname.slice(1)}). The tests drop the table.`,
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
    const outside = joinRoom("caio", "STUDIO");

    await chat.onMessage(ana, { type: "chat:send", messageText: "oi", idLocal: "l1" });

    const received = last(bia, "chat:message");
    assert.equal(received.message.messageText, "oi");
    assert.equal(received.message.author, "ana");
    assert.equal(last(ana, "chat:message").idLocal, "l1");
    assert.equal(last(outside, "chat:message"), undefined);
  });

  it("outside a room, no one writes", async () => {
    const { chat } = await setup();
    const loose = { name: "x", room: null, inbox: [] };
    await chat.onMessage(loose, { type: "chat:send", messageText: "oi" });
    assert.ok(last(loose, "chat:error"));
  });

  it("empty or oversized text is rejected", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    await chat.onMessage(ana, { type: "chat:send", messageText: "   " });
    await chat.onMessage(ana, { type: "chat:send", messageText: "a".repeat(5000) });
    assert.equal(last(ana, "chat:message"), undefined);
  });

  it("history is only from the room itself, from oldest to newest", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const caio = joinRoom("caio", "STUDIO");
    for (const text of ["um", "dois"]) {
      clock.now += 1000;
      await chat.onMessage(ana, { type: "chat:send", messageText: text });
    }
    await chat.onMessage(caio, { type: "chat:send", messageText: "another room" });

    await chat.onMessage(ana, { type: "chat:history" });
    const history = last(ana, "chat:history");
    assert.deepEqual(history.messages.map((m) => m.messageText), ["um", "dois"]);
    assert.equal(history.hasMore, false);
  });

  it("paginates history backwards", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    for (let i = 0; i < 120; i += 1) {
      clock.now += 1000;
      await chat.onMessage(ana, { type: "chat:send", messageText: `m${i}` });
    }
    await chat.onMessage(ana, { type: "chat:history" });
    const first = last(ana, "chat:history");
    assert.equal(first.messages.length, 100);
    assert.equal(first.hasMore, true);
    assert.equal(first.messages.at(-1).messageText, "m119");

    await chat.onMessage(ana, {
      type: "chat:history",
      before: first.messages[0].createdAt,
    });
    const second = last(ana, "chat:history");
    assert.equal(second.messages.length, 20);
    assert.equal(second.hasMore, false);
  });
});

describe("link previews", () => {
  const fakePreview = (requests) => async (url) => {
    requests.push(url);
    return { url, titulo: "Título da página", descricao: null, imagem: null, site: "exemplo.com" };
  };
  const waitForPreview = async (socket) => {
    for (let i = 0; i < 50 && !last(socket, "chat:preview"); i++) await new Promise((r) => setTimeout(r, 10));
    return last(socket, "chat:preview");
  };

  it("fetches the link preview, notifies the room and saves it in history", async () => {
    const requests = [];
    const { chat, join: joinRoom } = await setup({ fetchPreview: fakePreview(requests) });
    const ana = joinRoom("ana", "PATIO");
    const bia = joinRoom("bia", "PATIO");
    await chat.onMessage(ana, { type: "chat:send", messageText: "olha https://exemplo.com/artigo." });
    const notice = await waitForPreview(bia);
    assert.equal(notice.preview.titulo, "Título da página");
    assert.deepEqual(requests, ["https://exemplo.com/artigo"]);
    await chat.onMessage(bia, { type: "chat:history" });
    assert.equal(last(bia, "chat:history").messages[0].preview.site, "exemplo.com");
  });

  it("YouTube (which has its own player) and links inside code are not fetched", async () => {
    const requests = [];
    const { chat, join: joinRoom } = await setup({ fetchPreview: fakePreview(requests) });
    const ana = joinRoom("ana", "PATIO");
    await chat.onMessage(ana, { type: "chat:send", messageText: "https://youtu.be/dQw4w9WgXcQ" });
    await chat.onMessage(ana, { type: "chat:send", messageText: "```\nhttps://interno.local/x\n```" });
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(requests, []);
  });

  it("without a preview fetcher (previews off), nothing is fetched", async () => {
    const { chat, join: joinRoom } = await setup({ fetchPreview: null });
    const ana = joinRoom("ana", "PATIO");
    await chat.onMessage(ana, { type: "chat:send", messageText: "https://exemplo.com" });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(last(ana, "chat:preview"), undefined);
  });
});

describe("chat without joining the call", () => {
  it("an outsider reads the history of a room without a password", async () => {
    const { chat, join: joinRoom, guest: guest } = await setup();
    const ana = joinRoom("ana", "PATIO");
    await chat.onMessage(ana, { type: "chat:send", messageText: "hello to whoever arrives" });
    const outside = guest("caio");

    await chat.onMessage(outside, { type: "chat:peek", room: "patio" });

    const history = last(outside, "chat:history");
    assert.equal(history.room, "PATIO");
    assert.deepEqual(history.messages.map((m) => m.messageText), ["hello to whoever arrives"]);
  });

  it("and receives, live, whatever is said afterwards", async () => {
    const { chat, join: joinRoom, guest: guest } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const outside = guest("caio");
    await chat.onMessage(outside, { type: "chat:peek", room: "PATIO" });

    await chat.onMessage(ana, { type: "chat:send", messageText: "now yes" });

    assert.equal(last(outside, "chat:message").message.messageText, "now yes");
  });

  it("password-protected room: refuses, as it does today — nothing leaks", async () => {
    const { chat, join: joinRoom, guest: guest, protectedRooms } = await setup();
    const ana = joinRoom("ana", "VAULT");
    protectedRooms.add("VAULT");
    await chat.onMessage(ana, { type: "chat:send", messageText: "secret" });
    const outside = guest("caio");

    await chat.onMessage(outside, { type: "chat:peek", room: "VAULT" });
    await chat.onMessage(ana, { type: "chat:send", messageText: "another secret" });

    assert.ok(last(outside, "chat:error"));
    assert.equal(last(outside, "chat:history"), undefined);
    assert.equal(last(outside, "chat:message"), undefined);
  });

  it("room that does not exist: refuses", async () => {
    const { chat, guest: guest } = await setup();
    const outside = guest("caio");
    await chat.onMessage(outside, { type: "chat:peek", room: "NONE" });
    assert.ok(last(outside, "chat:error"));
  });

  // The case that went wrong: on a call, opening the chat from another room and write. The
  // chat that is on the screen counts, not the room the person is in.
  it("someone in one room who opens another room's chat writes in the open room", async () => {
    const { chat, join: joinRoom, roomMap: rooms } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const caio = joinRoom("caio", "PATIO");
    const bia = joinRoom("bia", "STUDIO");

    await chat.onMessage(ana, { type: "chat:peek", room: "STUDIO" });
    await chat.onMessage(ana, { type: "chat:send", messageText: "hello from the studio", idLocal: "l7" });

    assert.equal(last(bia, "chat:message").message.messageText, "hello from the studio");
    assert.equal(last(ana, "chat:message").idLocal, "l7");
    // Nothing went to the Courtyard, where she actually is.
    assert.equal(last(caio, "chat:message"), undefined);
    await chat.onMessage(ana, { type: "chat:history", room: "STUDIO" });
    assert.deepEqual(
      last(ana, "chat:history").messages.map((m) => m.messageText),
      ["hello from the studio"],
      "the history is the open room's",
    );
    assert.ok(rooms.get("PATIO").has(ana), "she is still in the Patio (the call does not change)");
  });

  it("joining a room ends outside reading", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const bia = joinRoom("bia", "STUDIO");
    await chat.onMessage(ana, { type: "chat:peek", room: "STUDIO" });

    // Changing rooms ends outside reading: from here on, writing is in the room she entered.
    ana.room = "STUDIO";
    chat.onJoin(ana);
    await chat.onMessage(ana, { type: "chat:send", messageText: "agora aqui" });

    assert.equal(last(bia, "chat:message").message.messageText, "agora aqui");
  });

  it("outsiders can also write: everyone in the room and outside readers receive it", async () => {
    const { chat, join: joinRoom, guest: guest } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const outside = guest("caio");
    const otherGuest = guest("duda");
    await chat.onMessage(outside, { type: "chat:peek", room: "PATIO" });
    await chat.onMessage(otherGuest, { type: "chat:peek", room: "PATIO" });

    await chat.onMessage(outside, { type: "chat:send", messageText: "hello, speaking from outside", idLocal: "l9" });

    const inside = last(ana, "chat:message");
    assert.equal(inside.message.messageText, "hello, speaking from outside");
    assert.equal(inside.message.author, "caio");
    assert.equal(last(outside, "chat:message").idLocal, "l9", "the sender recognizes their local id");
    assert.equal(last(otherGuest, "chat:message").message.messageText, "hello, speaking from outside");
    assert.equal(last(otherGuest, "chat:message").idLocal, undefined);
  });

  it("an outsider pins and deletes their own message — and not anyone else's", async () => {
    const { chat, join: joinRoom, guest: guest } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const outside = guest("caio");
    await chat.onMessage(outside, { type: "chat:peek", room: "PATIO" });
    await chat.onMessage(ana, { type: "chat:send", messageText: "from ana" });
    const fromAna = last(ana, "chat:message").message.id;
    await chat.onMessage(outside, { type: "chat:send", messageText: "from caio" });
    const fromCaio = last(outside, "chat:message").message.id;

    await chat.onMessage(outside, { type: "chat:pin", id: fromAna, pin: true });
    assert.ok(last(ana, "chat:pinned"), "anyone in the room can pin");
    await chat.onMessage(outside, { type: "chat:delete", id: fromAna });
    assert.ok(last(outside, "chat:error"), "deleting only your own");
    await chat.onMessage(outside, { type: "chat:delete", id: fromCaio });
    assert.equal(last(ana, "chat:deleted").message.id, fromCaio);
  });

  it("an outsider uploads files and voice through the same file route", async () => {
    const { chat, join: joinRoom, guest: guest } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const outside = guest("caio");
    await chat.onMessage(outside, { type: "chat:peek", room: "PATIO" });
    const server = await startServer(chat);
    await uploadFile(server, outside, "photo.png", "image/png", Buffer.from("png"));
    assert.equal(last(ana, "chat:message").message.author, "caio");
    assert.equal(last(ana, "chat:message").message.attachment.fileName, "photo.png");
    close(server);
  });

  it("without peeking or being in the room, they still cannot write", async () => {
    const { chat, join: joinRoom, guest: guest } = await setup();
    joinRoom("ana", "PATIO");
    const loose = guest("caio");
    await chat.onMessage(loose, { type: "chat:send", messageText: "intruder" });
    assert.ok(last(loose, "chat:error"));
  });

  it("requesting history for a room they are not peeking at is refused", async () => {
    const { chat, join: joinRoom, guest: guest } = await setup();
    joinRoom("ana", "PATIO");
    const outside = guest("caio");
    await chat.onMessage(outside, { type: "chat:history", room: "PATIO" });
    assert.ok(last(outside, "chat:error"));
    assert.equal(last(outside, "chat:history"), undefined);
  });

  it("stopping the peek, disconnecting or joining the room ends outside reading", async () => {
    const { chat, join: joinRoom, guest: guest } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const a = guest("a");
    const b = guest("b");
    const c = guest("c");
    for (const f of [a, b, c]) await chat.onMessage(f, { type: "chat:peek", room: "PATIO" });

    await chat.onMessage(a, { type: "chat:stop-peeking" });
    chat.onDisconnect(b);
    c.room = "PATIO"; // entered the room: their history request, without `sala`, ends the peek
    await chat.onMessage(c, { type: "chat:history" });
    for (const f of [a, b, c]) f.inbox.length = 0;
    await chat.onMessage(ana, { type: "chat:send", messageText: "later" });

    assert.equal(last(a, "chat:message"), undefined);
    assert.equal(last(b, "chat:message"), undefined);
    assert.equal(last(c, "chat:message"), undefined, "c is no longer in the outside list (and the fake does not add them to the members)");
  });

  it("pinning and deleting by someone inside also reach the outside reader", async () => {
    const { chat, join: joinRoom, guest: guest } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const outside = guest("caio");
    await chat.onMessage(outside, { type: "chat:peek", room: "PATIO" });
    await chat.onMessage(ana, { type: "chat:send", messageText: "x" });
    const id = last(ana, "chat:message").message.id;
    await chat.onMessage(ana, { type: "chat:pin", id, pin: true });
    assert.ok(last(outside, "chat:pinned"));
    await chat.onMessage(ana, { type: "chat:delete", id });
    assert.ok(last(outside, "chat:deleted"));
  });
});

describe("deletion", () => {
  it("the sender deletes it for the whole room, including the file and the pin", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const bia = joinRoom("bia", "PATIO");
    const server = await startServer(chat);
    await uploadFile(server, ana, "photo.png", "image/png", Buffer.from("png"));
    const message = last(ana, "chat:message").message;
    await chat.onMessage(ana, { type: "chat:pin", id: message.id, pin: true });

    await chat.onMessage(ana, { type: "chat:delete", id: message.id });

    const deleted = last(bia, "chat:deleted").message;
    assert.deepEqual(deleted, {
      id: message.id,
      author: "ana",
      // No account (test socket), the author is just the name.
      authorId: null,
      // Nobody here is a bot: the badge is off.
      authorIsBot: false,
      createdAt: message.createdAt,
      deletedAt: clock.now,
    });
    const downloaded = await fetch(new URL(message.attachment.url, server.url));
    assert.equal(downloaded.status, 404);
    await chat.onMessage(ana, { type: "chat:history" });
    const stored = last(ana, "chat:history").messages[0];
    assert.deepEqual(stored, deleted);
    assert.deepEqual(last(ana, "chat:history").pinned, []);
    close(server);
  });

  it("another person cannot delete the message", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const bia = joinRoom("bia", "PATIO");
    await chat.onMessage(ana, { type: "chat:send", messageText: "mine" });
    const id = last(ana, "chat:message").message.id;

    await chat.onMessage(bia, { type: "chat:delete", id });

    assert.ok(last(bia, "chat:error"));
    await chat.onMessage(ana, { type: "chat:history" });
    assert.equal(last(ana, "chat:history").messages[0].id, id);
  });

  it("does not delete an item from another room", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const caio = joinRoom("caio", "STUDIO");
    await chat.onMessage(ana, { type: "chat:send", messageText: "mine" });
    const id = last(ana, "chat:message").message.id;
    await chat.onMessage(caio, { type: "chat:delete", id });
    assert.ok(last(caio, "chat:error"));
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
    await chat.onMessage(ana, { type: "chat:send", messageText: "mine" });
    const { id, authorId } = last(ana, "chat:message").message;
    assert.equal(authorId, "conta-ana");

    ana.name = "Ana Nova";
    await chat.onMessage(ana, { type: "chat:delete", id });
    assert.equal(last(bia, "chat:deleted").message.id, id);

    // Anyone who has another account does not receive the message for using the same name.
    const other = joinRoom("ana", "PATIO");
    other.conta = { id: "conta-outra" };
    await chat.onMessage(other, { type: "chat:send", messageText: "not hers" });
    const second = last(other, "chat:message").message.id;
    await chat.onMessage(ana, { type: "chat:delete", id: second });
    assert.ok(last(ana, "chat:error"));
  });
});

describe("pinned messages", () => {
  it("anyone in the room can pin, and the whole room is notified", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const bia = joinRoom("bia", "PATIO");
    await chat.onMessage(ana, { type: "chat:send", messageText: "important" });
    const { id } = last(ana, "chat:message").message;

    await chat.onMessage(bia, { type: "chat:pin", id, pin: true });
    const pinEvent = last(ana, "chat:pinned").message;
    assert.equal(pinEvent.pinnedBy, "bia");
    assert.ok(pinEvent.pinnedAt);

    await chat.onMessage(ana, { type: "chat:history" });
    assert.deepEqual(last(ana, "chat:history").pinned.map((m) => m.id), [id]);

    await chat.onMessage(ana, { type: "chat:pin", id, pin: false });
    assert.equal(last(bia, "chat:pinned").message.pinnedAt, null);
  });

  it("does not pin an item from another room", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const caio = joinRoom("caio", "STUDIO");
    await chat.onMessage(ana, { type: "chat:send", messageText: "mine" });
    const { id } = last(ana, "chat:message").message;
    await chat.onMessage(caio, { type: "chat:pin", id, pin: true });
    assert.equal(last(ana, "chat:pinned"), undefined);
  });
});

describe("expiry", () => {
  it("deletes what has expired, except pinned items, and notifies the room", async () => {
    const { chat, join: joinRoom } = await setup({ days: 7 });
    const ana = joinRoom("ana", "PATIO");
    await chat.onMessage(ana, { type: "chat:send", messageText: "old" });
    const oldMessage = last(ana, "chat:message").message.id;
    await chat.onMessage(ana, { type: "chat:send", messageText: "pinned" });
    const pinnedMessage = last(ana, "chat:message").message.id;
    await chat.onMessage(ana, { type: "chat:pin", id: pinnedMessage, pin: true });

    clock.now += 7 * DAY + 1;
    await chat.onMessage(ana, { type: "chat:send", messageText: "new" });
    await chat.clean();

    assert.deepEqual(last(ana, "chat:removed").ids, [oldMessage]);
    await chat.onMessage(ana, { type: "chat:history" });
    assert.deepEqual(
      last(ana, "chat:history").messages.map((m) => m.messageText),
      ["pinned", "new"],
    );
  });

  it("with no expiry configured, nothing expires", async () => {
    const { chat, join: joinRoom } = await setup({ days: null });
    const ana = joinRoom("ana", "PATIO");
    await chat.onMessage(ana, { type: "chat:send", messageText: "forever" });
    clock.now += 3650 * DAY;
    await chat.clean();
    await chat.onMessage(ana, { type: "chat:history" });
    assert.equal(last(ana, "chat:history").messages.length, 1);
  });
});

describe("room that disappears", () => {
  it("takes the whole chat with it, pinned items and files included", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "MINE");
    const server = await startServer(chat);
    await uploadFile(server, ana, "photo.png", "image/png", Buffer.from("png"));
    await chat.onMessage(ana, { type: "chat:send", messageText: "oi" });
    const { id } = last(ana, "chat:message").message;
    await chat.onMessage(ana, { type: "chat:pin", id, pin: true });

    await chat.onRoomRemoved("MINE");

    await chat.onMessage(ana, { type: "chat:history" });
    const history = last(ana, "chat:history");
    assert.equal(history.messages.length, 0);
    assert.equal(history.pinned.length, 0);
    assert.deepEqual(await filesOnDisk(), []);
    close(server);
  });

  it("on startup, deletes the chat of rooms that no longer exist", async () => {
    const rooms = fakeRooms();
    const ana = rooms.join("ana", "EPHEMERAL");
    const { chat } = await setup({ rooms: rooms });
    await chat.onMessage(ana, { type: "chat:send", messageText: "oi" });
    rooms.roomMap.delete("EPHEMERAL");

    await chat.cleanOrphans();

    const returns = rooms.join("ana", "EPHEMERAL");
    await chat.onMessage(returns, { type: "chat:history" });
    assert.equal(last(returns, "chat:history").messages.length, 0);
  });
});

describe("files without an owner", () => {
  it("on startup, deletes from storage whatever no item references", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    const server = await startServer(chat);
    await uploadFile(server, ana, "stays.txt", "text/plain", Buffer.from("x"));
    close(server);
    const [referenced] = await filesOnDisk();
    // Leftovers from a changed database, and half an upload from a drop.
    await writeFile(joinPath(folder, "arquivos", "11111111-1111-4111-8111-111111111111"), "orphan");
    await writeFile(joinPath(folder, "arquivos", "22222222-2222-4222-8222-222222222222.parcial"), "half");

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

    const response = await uploadFile(server, ana, "note 1.ogg", "audio/ogg", Buffer.from("sound"), "voz");
    assert.equal(response.status, 201);
    const { message: chatMessage } = last(bia, "chat:message");
    assert.equal(chatMessage.kind, "voice");
    assert.equal(chatMessage.attachment.fileName, "note 1.ogg");
    assert.equal(chatMessage.attachment.size, 5);

    const downloaded = await fetch(new URL(chatMessage.attachment.url, server.url));
    assert.equal(downloaded.status, 200);
    assert.equal(await downloaded.text(), "sound");
    assert.equal(downloaded.headers.get("content-type"), "audio/ogg");
    assert.equal(
      downloaded.headers.get("content-disposition"),
      "inline; filename*=UTF-8''note%201.ogg",
    );
    assert.equal(downloaded.headers.get("x-content-type-options"), "nosniff");
  });

  it("keeps the original name and mime when audio, image or file is sent with the client headers", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    server = await startServer(chat);

    const audio = await uploadFile(server, ana, "Reunião de dezembro.ogg", "audio/ogg", Buffer.from("sound"), "voz");
    assert.equal(audio.status, 201);
    const audioMessage = last(ana, "chat:message").message;
    assert.equal(audioMessage.kind, "voice");
    assert.equal(audioMessage.attachment.fileName, "Reunião de dezembro.ogg");
    assert.equal(audioMessage.attachment.mime, "audio/ogg");
    const audioResponse = await fetch(new URL(audioMessage.attachment.url, server.url));
    assert.equal(audioResponse.headers.get("content-type"), "audio/ogg");
    assert.equal(
      audioResponse.headers.get("content-disposition"),
      "inline; filename*=UTF-8''Reuni%C3%A3o%20de%20dezembro.ogg",
    );

    const image = await uploadFile(server, ana, "Foto da festa.png", "image/png", Buffer.from("png"));
    assert.equal(image.status, 201);
    const imageMessage = last(ana, "chat:message").message;
    assert.equal(imageMessage.attachment.fileName, "Foto da festa.png");
    assert.equal(imageMessage.attachment.mime, "image/png");
    const imageResponse = await fetch(new URL(imageMessage.attachment.url, server.url));
    assert.equal(imageResponse.headers.get("content-type"), "image/png");
    assert.match(imageResponse.headers.get("content-disposition"), /^inline; filename\*=UTF-8''Foto%20da%20festa\.png$/);

    const file = await uploadFile(server, ana, "notas finais.pdf", "", Buffer.from("pdf"));
    assert.equal(file.status, 201);
    const fileMessage = last(ana, "chat:message").message;
    assert.equal(fileMessage.attachment.fileName, "notas finais.pdf");
    assert.equal(fileMessage.attachment.mime, "application/pdf");
    const fileResponse = await fetch(new URL(fileMessage.attachment.url, server.url));
    assert.equal(
      fileResponse.headers.get("content-disposition"),
      "attachment; filename*=UTF-8''notas%20finais.pdf",
    );
  });

  it("still accepts the legacy Portuguese upload headers", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    server = await startServer(chat);
    const response = await uploadFile(
      server,
      ana,
      "antigo.ogg",
      "audio/ogg",
      Buffer.from("old"),
      "voz",
      "legacy",
    );
    assert.equal(response.status, 201);
    const message = last(ana, "chat:message").message;
    assert.equal(message.kind, "voice");
    assert.equal(message.attachment.fileName, "antigo.ogg");
  });

  it("strips embedded metadata from uploaded media before storing", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    server = await startServer(chat);
    const exif = Buffer.from("Exif\0\0SEGREDO", "latin1");
    const jpeg = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x0f]),
      exif,
      Buffer.from([0xff, 0xda, 0x00, 0x02, 0x11, 0xff, 0xd9]),
    ]);
    const response = await uploadFile(server, ana, "foto.jpg", "image/jpeg", jpeg);
    assert.equal(response.status, 201);
    const message = last(ana, "chat:message").message;
    const downloaded = Buffer.from(
      await (await fetch(new URL(message.attachment.url, server.url))).arrayBuffer(),
    );
    assert.equal(downloaded.includes(Buffer.from("SEGREDO")), false);
    assert.ok(downloaded.length < jpeg.length);
  });

  it("audio that arrives without a type gets it from the extension and plays in the app", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    server = await startServer(chat);
    await uploadFile(server, ana, "music.mp3", "", Buffer.from("ID3"));
    const { message: chatMessage } = last(ana, "chat:message");
    assert.equal(chatMessage.attachment.mime, "audio/mpeg");
    const response = await fetch(new URL(chatMessage.attachment.url, server.url));
    assert.equal(response.headers.get("content-type"), "audio/mpeg");
    assert.match(response.headers.get("content-disposition"), /^inline/);
  });

  it("serves ranges: that is what allows seeking within audio and video", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    server = await startServer(chat);
    await uploadFile(server, ana, "voice.webm", "audio/webm", Buffer.from("0123456789"), "voz");
    const url = new URL(last(ana, "chat:message").message.attachment.url, server.url);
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
    const intruder = { token: "made-up" };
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
    assert.equal(last(ana, "chat:message"), undefined);
  });

  it("a tampered URL does not download", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    server = await startServer(chat);
    await uploadFile(server, ana, "a.txt", "text/plain", Buffer.from("x"));
    const url = new URL(last(ana, "chat:message").message.attachment.url, server.url);
    url.searchParams.set("sig", "0".repeat(64));
    assert.equal((await fetch(url)).status, 403);
  });

  it("SVG and unknown types are served as downloads, never on the page", async () => {
    const { chat, join: joinRoom } = await setup();
    const ana = joinRoom("ana", "PATIO");
    server = await startServer(chat);
    await uploadFile(server, ana, "x.svg", "image/svg+xml", Buffer.from("<svg/>"));
    const url = new URL(last(ana, "chat:message").message.attachment.url, server.url);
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

function uploadFile(server, socket, name, mime, body, kind = "arquivo", style = "current") {
  return fetch(`${server.url}/chat/arquivos`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${socket.token}`,
      // Empty simulates the file the system delivers without a type.
      "Content-Type": mime || "application/octet-stream",
      ...(style === "legacy"
        ? {
            "X-Vertice-Nome": encodeURIComponent(name),
            "X-Vertice-Tipo": kind,
          }
        : {
            "X-Vertice-Name": encodeURIComponent(name),
            "X-Vertice-Kind": kind,
          }),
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
