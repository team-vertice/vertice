// Mention notifies who has been tagged wherever the person is: the real server
// (SQLite, VERTICE_AUTH=server) resolves account, presence and room access, and the
// warning arrives for `chat:mention` — not for `chat:message`, which only goes to
// who is in the room.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
delete process.env.VERTICE_CHAT_S3_ENDPOINT;
delete process.env.VERTICE_ADMIN_PORT;
delete process.env.GOOGLE_CLIENT_ID;
delete process.env.VERTICE_CONVIDADOS;
delete process.env.VERTICE_DONO;
const folder = mkdtempSync(join(tmpdir(), "vertice-mencoes-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
const { startVerticeServer } = await import("./server.js");

const PASSWORD = "senha-boa-123";
const MURAL = "MURAL";
const OTHER = "ESTUDIO";
let server;
const abertos = [];

before(async () => {
  server = await startVerticeServer({ port: 0, chat: { dataDir: folder } });
});

after(async () => {
  for (const ws of abertos) ws.terminate();
  await server.close();
  delete process.env.VERTICE_AUTH;
  delete process.env.VERTICE_JWT_SEGREDO;
  rmSync(folder, { recursive: true, force: true });
});

async function client() {
  const ws = new WebSocket(`ws://localhost:${server.port}`);
  const received = [];
  ws.on("message", (bruto) => received.push(JSON.parse(String(bruto))));
  abertos.push(ws);
  await new Promise((r) => ws.once("open", r));
  const speak = (m) => ws.send(JSON.stringify(m));
  const esperar = async (teste, ms = 4000) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const achada = [...received].reverse().find(teste);
      if (achada) return achada;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("the expected message did not arrive");
  };
  /**
 * It only takes a short time to prove that something is *not* enough.
 */
  const silencio = async (teste, ms = 600) => {
    await new Promise((r) => setTimeout(r, ms));
    return !received.some(teste);
  };
  /**
 * Current role of the box: what arrives from now on is new.
 */
  const marco = () => received.length;
  const esperarDepois = async (teste, start, ms = 4000) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const achada = received.slice(start).find(teste);
      if (achada) return achada;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("the expected message did not arrive");
  };
  const silencioDepois = async (teste, start, ms = 600) => {
    await new Promise((r) => setTimeout(r, ms));
    return !received.slice(start).some(teste);
  };
  speak({ type: "client", protocol: 2, version: "1.10.1" });
  await esperar((m) => m.type === "auth-config");
  return {
    ws,
    falar: speak,
    esperar,
    silencio,
    marco,
    esperarDepois,
    silencioDepois,
    recebidas: received,
  };
}

async function registrar(name) {
  const c = await client();
  c.falar({ type: "register", username: name, password: PASSWORD });
  const auth = await c.esperar((m) => m.type === "auth");
  await c.esperar((m) => m.type === "authenticated");
  return { ...c, profile: auth.profile };
}

describe("a mention notifies wherever the person is", () => {
  let bia;
  let ana;

  before(async () => {
    bia = await registrar("bia");
    // Bia text room: only it opens. Ana stays out of it.
    bia.falar({ type: "create-room", code: MURAL, name: "Mural", kind: "texto" });
    await bia.esperar((m) => m.type === "room:opened" && m.code === MURAL);

    // Ana enters another room (voice ESTUDIO), to prove that there is no need
    // being in the same room — not even the same type of room.
    ana = await registrar("ana");
    ana.falar({ type: "join-room", code: OTHER });
    await ana.esperar((m) => m.type === "room-joined" && m.room.code === OTHER);
  });

  it("whoever was mentioned receives the notice, even in another room", async () => {
    bia.falar({ type: "chat:send", messageText: "oi @ana, dá uma olhada" });

    const mencao = await ana.esperar((m) => m.type === "chat:mention");
    assert.equal(mencao.from, "bia");
    assert.equal(mencao.room.code, MURAL);
    assert.equal(mencao.room.name, "Mural");
    assert.match(mencao.messageText, /@ana/);
    assert.ok(mencao.id, "o aviso carrega o id da mensagem");

    // The message itself does not go to those outside the room: the mention is the one who warns.
    assert.equal(ana.recebidas.some((m) => m.type === "chat:message"), false);
  });

  it("the display name applies, with a space, typed by hand", async () => {
    ana.falar({ type: "account:display", displayName: "Ana Clara" });
    await ana.esperar((m) => m.type === "account:profile");
    const start = ana.marco();

    bia.falar({ type: "chat:send", messageText: "@Ana Clara olha isso" });

    const mencao = await ana.esperarDepois((m) => m.type === "chat:mention", start);
    assert.match(mencao.messageText, /@Ana Clara/);
  });

  it("whoever cannot see the room is not notified", async () => {
    // Ana's account is explicitly blocked from this room.
    bia.falar({
      type: "room:permission",
      code: MURAL,
      target: `conta:${ana.profile.id}`,
      key: "acessar",
      value: "negar",
    });
    await bia.esperar((m) => m.type === "room:permissions");

    const start = ana.marco();
    bia.falar({ type: "chat:send", messageText: "@ana continua aí?" });
    assert.equal(
      await ana.silencioDepois((m) => m.type === "chat:mention", start),
      true,
      "a mention of someone who cannot read the room does not become a notice",
    );
  });

  it("whoever was blocked is notified again when access returns", async () => {
    const start = ana.marco();
    bia.falar({
      type: "room:permission",
      code: MURAL,
      target: `conta:${ana.profile.id}`,
      key: "acessar",
      value: "permitir",
    });
    await bia.esperar((m) => m.type === "room:permissions");

    bia.falar({ type: "chat:send", messageText: "@ana voltou" });
    await ana.esperarDepois((m) => m.type === "chat:mention", start);
  });

  it("a guest connected in another room also receives the mention", async () => {
    const visita = await client();
    visita.falar({ type: "guest", guestName: "visita" });
    await visita.esperar((m) => m.type === "auth");
    await visita.esperar((m) => m.type === "authenticated");
    visita.falar({ type: "join-room", code: OTHER });
    await visita.esperar((m) => m.type === "room-joined" && m.room.code === OTHER);

    bia.falar({ type: "chat:send", messageText: "@visita olha o mural" });
    const mencao = await visita.esperar((m) => m.type === "chat:mention");
    assert.equal(mencao.from, "bia");
    assert.equal(mencao.room.code, MURAL);
    assert.match(mencao.messageText, /@visita/);
  });

  it("mentioning yourself notifies no one", async () => {
    const start = bia.marco();
    bia.falar({ type: "chat:send", messageText: "@bia e eu com isso" });
    assert.equal(
      await bia.silencioDepois((m) => m.type === "chat:mention", start),
      true,
    );
  });
});
