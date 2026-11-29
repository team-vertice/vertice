// The list of rooms that the server sends to everyone: who is in each room, and only
// in rooms without a password. Up the real server, with WebSocket clients.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
delete process.env.VERTICE_AUTH;
delete process.env.VERTICE_JWT_SEGREDO;
delete process.env.VERTICE_CHAT_S3_ENDPOINT;
delete process.env.VERTICE_ADMIN_PORT;
const folder = mkdtempSync(join(tmpdir(), "vertice-salas-"));
process.env.VERTICE_CHAT_DADOS = folder;
const { startVerticeServer } = await import("./server.js");

let server;
const abertos = [];
before(async () => {
  server = await startVerticeServer({ port: 0, chat: { dataDir: folder } });
});
after(async () => {
  for (const ws of abertos) ws.terminate();
  await server.close();
  rmSync(folder, { recursive: true, force: true });
});

async function client(name) {
  const ws = new WebSocket(`ws://localhost:${server.port}`);
  const received = [];
  ws.on("message", (bruto) => received.push(JSON.parse(String(bruto))));
  abertos.push(ws);
  await new Promise((r) => ws.once("open", r));
  const speak = (m) => ws.send(JSON.stringify(m));
  const esperar = async (teste, ms = 3000) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const achada = [...received].reverse().find(teste);
      if (achada) return achada;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("the expected message did not arrive");
  };
  speak({ type: "client", protocol: 2, version: "2.10.0" });
  await esperar((m) => m.type === "auth-config");
  speak({ type: "guest", guestName: name });
  await esperar((m) => m.type === "authenticated");
  return { falar: speak, esperar, recebidas: received };
}

const room = (m, codigo) => m.rooms.find((r) => r.code === codigo);
const aListaCom = (codigo, teste) => (m) => m.type === "rooms" && teste(room(m, codigo));

async function contaLocal(name) {
  const c = await client(name);
  c.falar({ type: "logout" });
  await c.esperar((m) => m.type === "logged-out", 10000);
  c.falar({ type: "register", username: name, password: "senha-boa-123" });
  await c.esperar(
    (m) => m.type === "authenticated" && m.account === true,
    10000,
  );
  await c.esperar(
    (m) => m.type === "rooms" && m.rooms.some((room) => room.manage),
    10000,
  );
  return c;
}

describe("room list with participants", () => {
  it("each room without a password brings who is in it, with each one's state", async () => {
    const ana = await client("ana");
    const bia = await client("bia");
    ana.falar({ type: "join-room", code: "PATIO" });
    bia.falar({ type: "join-room", code: "PATIO" });
    const list = await bia.esperar(aListaCom("PATIO", (s) => s?.participants?.length === 2));
    assert.deepEqual(room(list, "PATIO").participants.map((p) => p.displayName).sort(), ["ana", "bia"]);
    assert.equal(room(list, "PATIO").count, 2);
    assert.deepEqual(Object.keys(room(list, "PATIO").participants[0]).sort(), ["account", "accountId", "avatar", "avatarMime", "camera", "deafened", "displayName", "id", "muted", "owner", "role", "roles", "screenSharing", "serverDeafened", "serverMuted", "status", "userName", "vpn", "vpnIp"]);
    // Anyone outside any room also receives it.
    const fora = await client("caio");
    const vista = await fora.esperar(aListaCom("PATIO", (s) => s?.participants?.length === 2));
    assert.equal(room(vista, "ESTUDIO").participants.length, 0);
  });

  it("status chosen by one reaches the room list of the others", async () => {
    const ana = await client("ana-status");
    const bia = await client("bia-status");
    ana.falar({ type: "join-room", code: "PATIO" });
    bia.falar({ type: "join-room", code: "PATIO" });
    ana.falar({ type: "status", status: "busy" });
    const list = await bia.esperar(
      aListaCom(
        "PATIO",
        (s) =>
          s?.participants?.find((p) => p.displayName === "ana-status")?.status ===
          "busy",
      ),
    );
    assert.equal(
      room(list, "PATIO").participants.find((p) => p.displayName === "ana-status")
        .status,
      "busy",
    );
  });

  it("changing state (muted, screen) reaches everyone through the list itself", async () => {
    const dani = await client("dani");
    const eva = await client("eva");
    dani.falar({ type: "join-room", code: "VARANDA" });
    await eva.esperar(aListaCom("VARANDA", (s) => s?.participants?.some((p) => p.displayName === "dani")));
    dani.falar({ type: "presence", muted: false, screenSharing: true, deafened: false });
    const list = await eva.esperar(aListaCom("VARANDA", (s) => s?.participants?.find((p) => p.displayName === "dani")?.screenSharing === true));
    assert.equal(room(list, "VARANDA").participants.find((p) => p.displayName === "dani").muted, false);
  });

  it("camera presence reaches the room list", async () => {
    const ana = await client("ana-camera");
    const bia = await client("bia-camera");
    ana.falar({ type: "join-room", code: "PATIO" });
    bia.falar({ type: "join-room", code: "PATIO" });
    await bia.esperar(
      (m) => m.type === "rooms" && room(m, "PATIO")?.participants?.some((p) => p.displayName === "ana-camera"),
    );
    ana.falar({
      type: "presence",
      muted: false,
      screenSharing: false,
      deafened: false,
      camera: true,
    });
    const comCamera = await bia.esperar(
      (m) =>
        m.type === "rooms" &&
        room(m, "PATIO")?.participants?.find((p) => p.displayName === "ana-camera")?.camera === true,
    );
    assert.ok(comCamera);
    ana.falar({
      type: "presence",
      muted: false,
      screenSharing: false,
      deafened: false,
      camera: false,
    });
    await bia.esperar(
      (m) =>
        m.type === "rooms" &&
        room(m, "PATIO")?.participants?.find((p) => p.displayName === "ana-camera")?.camera === false,
    );
  });

  it("password-protected room: only the count, without names", async () => {
    const owner = await client("dono");
    owner.falar({ type: "create-room", code: "COFRE", password: "abcd" });
    const list = await owner.esperar(aListaCom("COFRE", (s) => s?.count === 1));
    assert.equal(room(list, "COFRE").protected, true);
    assert.deepEqual(room(list, "COFRE").participants, []);
    const curioso = await client("curioso");
    const vista = await curioso.esperar(aListaCom("COFRE", (s) => s?.count === 1));
    assert.deepEqual(room(vista, "COFRE").participants, []);
    assert.equal(JSON.stringify(curioso.recebidas).includes("dono\",\"account"), false, "o nome do dono não vaza para quem não entrou");
  });

  it("peeking at a password-protected room's chat is refused by the real server", async () => {
    const owner = await client("dono2");
    owner.falar({ type: "create-room", code: "TRANCA", password: "abcd" });
    await owner.esperar((m) => m.type === "room-joined");
    owner.falar({ type: "chat:send", messageText: "só para dentro" });
    const curioso = await client("curioso2");
    curioso.falar({ type: "chat:peek", room: "TRANCA" });
    await curioso.esperar((m) => m.type === "chat:error");
    assert.equal(curioso.recebidas.some((m) => m.type === "chat:history"), false);
  });
});

describe("room management in local mode", () => {
  it("the in-memory account creates a permanent room and opens its settings", async () => {
    const dono = await contaLocal("dono-local");
    dono.falar({ type: "create-room", code: "FIXA", roomName: "Sala fixa" });
    const created = await dono.esperar(
      (m) => m.type === "room-created" && m.code === "FIXA",
      10000,
    );
    assert.equal(created.temporary, false);

    const list = await dono.esperar(
      (m) => m.type === "rooms" && room(m, "FIXA")?.manage === true,
      10000,
    );
    assert.ok(list);

    dono.falar({ type: "room:permissions", code: "FIXA" });
    const permissions = await dono.esperar(
      (m) => m.type === "room:permissions" && m.code === "FIXA",
      10000,
    );
    assert.equal(permissions.permanent, false);
  });

  it("a guest still creates only temporary rooms and does not manage them", async () => {
    const visita = await client("visita-local");
    visita.falar({ type: "create-room", code: "TEMP", roomName: "Sala temporária" });
    const created = await visita.esperar(
      (m) => m.type === "room-created" && m.code === "TEMP",
      10000,
    );
    assert.equal(created.temporary, true);

    const list = await visita.esperar(
      (m) => m.type === "rooms" && room(m, "TEMP")?.manage === false,
      10000,
    );
    assert.ok(list);

    visita.falar({ type: "room:permissions", code: "TEMP" });
    const error = await visita.esperar(
      (m) => m.type === "room:error" && m.code === "TEMP",
      10000,
    );
    assert.match(error.message, /não pode gerenciar/i);
  });
});

describe("call attention", () => {
  it("with a recipient only that person shakes; without one, the whole room shakes", async () => {
    const ana = await client("shake-ana");
    const bia = await client("shake-bia");
    const caio = await client("shake-caio");
    const dani = await client("shake-dani");
    for (const person of [ana, bia, caio, dani]) {
      person.falar({ type: "join-room", code: "PATIO" });
      await person.esperar((m) => m.type === "room-joined" && m.room.code === "PATIO");
    }
    const anaId = ana.recebidas.find((m) => m.type === "session")?.id;
    const biaId = bia.recebidas.find((m) => m.type === "session")?.id;
    const daniId = dani.recebidas.find((m) => m.type === "session")?.id;

    ana.falar({ type: "shake", to: biaId });
    const soBia = await bia.esperar(
      (m) => m.type === "shake" && m.from === anaId,
    );
    assert.equal(soBia.from, anaId);
    await new Promise((r) => setTimeout(r, 250));
    assert.equal(
      caio.recebidas.some((m) => m.type === "shake" && m.from === anaId),
      false,
      "a chamada individual não pode tremer a tela de mais ninguém",
    );

    // Another sender, because the same socket has a 3 s interval between calls.
    dani.falar({ type: "shake" });
    await bia.esperar((m) => m.type === "shake" && m.from === daniId);
    await caio.esperar((m) => m.type === "shake" && m.from === daniId);
  });
});
