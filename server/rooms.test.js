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
  speak({ type: "cliente", protocolo: 1, versao: "teste" });
  await esperar((m) => m.type === "rooms");
  speak({ type: "guest", name: name });
  await esperar((m) => m.type === "authenticated");
  return { falar: speak, esperar, recebidas: received };
}

const room = (m, codigo) => m.rooms.find((r) => r.code === codigo);
const aListaCom = (codigo, teste) => (m) => m.type === "rooms" && teste(room(m, codigo));

describe("room list with participants", () => {
  it("each room without a password brings who is in it, with each one's state", async () => {
    const ana = await client("ana");
    const bia = await client("bia");
    ana.falar({ type: "join-room", code: "PATIO" });
    bia.falar({ type: "join-room", code: "PATIO" });
    const list = await bia.esperar(aListaCom("PATIO", (s) => s?.participantes?.length === 2));
    assert.deepEqual(room(list, "PATIO").participantes.map((p) => p.name).sort(), ["ana", "bia"]);
    assert.equal(room(list, "PATIO").count, 2);
    assert.deepEqual(Object.keys(room(list, "PATIO").participantes[0]).sort(), ["account", "avatar", "avatarMime", "cargo", "deafened", "id", "muted", "name", "screenSharing", "status"]);
    // Anyone outside any room also receives it.
    const fora = await client("caio");
    const vista = await fora.esperar(aListaCom("PATIO", (s) => s?.participantes?.length === 2));
    assert.equal(room(vista, "ESTUDIO").participantes.length, 0);
  });

  it("status chosen by one reaches the room list of the others", async () => {
    const ana = await client("ana-status");
    const bia = await client("bia-status");
    ana.falar({ type: "join-room", code: "PATIO" });
    bia.falar({ type: "join-room", code: "PATIO" });
    ana.falar({ type: "status", status: "ocupado" });
    const list = await bia.esperar(
      aListaCom(
        "PATIO",
        (s) =>
          s?.participantes?.find((p) => p.name === "ana-status")?.status ===
          "ocupado",
      ),
    );
    assert.equal(
      room(list, "PATIO").participantes.find((p) => p.name === "ana-status")
        .status,
      "ocupado",
    );
  });

  it("changing state (muted, screen) reaches everyone through the list itself", async () => {
    const dani = await client("dani");
    const eva = await client("eva");
    dani.falar({ type: "join-room", code: "VARANDA" });
    await eva.esperar(aListaCom("VARANDA", (s) => s?.participantes?.some((p) => p.name === "dani")));
    dani.falar({ type: "presence", muted: false, screenSharing: true, deafened: false });
    const list = await eva.esperar(aListaCom("VARANDA", (s) => s?.participantes?.find((p) => p.name === "dani")?.screenSharing === true));
    assert.equal(room(list, "VARANDA").participantes.find((p) => p.name === "dani").muted, false);
  });

  it("password-protected room: only the count, without names", async () => {
    const owner = await client("dono");
    owner.falar({ type: "create-room", code: "COFRE", password: "abcd" });
    const list = await owner.esperar(aListaCom("COFRE", (s) => s?.count === 1));
    assert.equal(room(list, "COFRE").protegida, true);
    assert.deepEqual(room(list, "COFRE").participantes, []);
    const curioso = await client("curioso");
    const vista = await curioso.esperar(aListaCom("COFRE", (s) => s?.count === 1));
    assert.deepEqual(room(vista, "COFRE").participantes, []);
    assert.equal(JSON.stringify(curioso.recebidas).includes("dono\",\"account"), false, "o nome do dono não vaza para quem não entrou");
  });

  it("peeking at a password-protected room's chat is refused by the real server", async () => {
    const owner = await client("dono2");
    owner.falar({ type: "create-room", code: "TRANCA", password: "abcd" });
    await owner.esperar((m) => m.type === "room-joined");
    owner.falar({ type: "chat:enviar", texto: "só para dentro" });
    const curioso = await client("curioso2");
    curioso.falar({ type: "chat:espiar", sala: "TRANCA" });
    await curioso.esperar((m) => m.type === "chat:erro");
    assert.equal(curioso.recebidas.some((m) => m.type === "chat:historico"), false);
  });
});
