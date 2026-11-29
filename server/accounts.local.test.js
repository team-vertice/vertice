// Desktop forces local mode even if the environment has VERTICE_AUTH=server and DATABASE_URL:
// accounts in memory, without role tables, without JWT.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
process.env.VERTICE_AUTH = "servidor";
const folder = mkdtempSync(join(tmpdir(), "vertice-contas-local-"));
process.env.VERTICE_CHAT_DADOS = folder;
const { startVerticeServer } = await import("./server.js");

let server;
const abertos = [];

before(async () => {
  server = await startVerticeServer({
    port: 0,
    auth: "local",
    chat: { dataDir: folder },
  });
});

after(async () => {
  for (const ws of abertos) ws.terminate();
  await server.close();
  delete process.env.VERTICE_AUTH;
  rmSync(folder, { recursive: true, force: true });
});

async function client() {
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
  return { falar: speak, esperar, recebidas: received };
}

describe("forced local mode", () => {
  it("announces local mode and does not create account tables", async () => {
    const c = await client();
    const config = await c.esperar((m) => m.type === "auth-config");
    assert.equal(config.mode, "local");
    assert.equal(config.roles, false);
    assert.equal(existsSync(join(folder, "contas.sqlite")), false);
  });

  it("guest continues to enter memory, with the usual opaque token", async () => {
    const c = await client();
    const session = await c.esperar((m) => m.type === "session");
    assert.ok(session.token);
    c.falar({ type: "guest", guestName: "visita" });
    const auth = await c.esperar((m) => m.type === "authenticated");
    assert.equal(auth.account, false);
    assert.equal(auth.profile.id, null);
    assert.equal(auth.profile.guest, true);
    assert.equal(auth.profile.avatar, null);
  });

  it("switching an account to a temporary name clears the account on that socket", async () => {
    const c = await client();
    await c.esperar((m) => m.type === "auth-config");
    c.falar({
      type: "register",
      username: "troca",
      password: "senha-boa-123",
    });
    await c.esperar((m) => m.type === "authenticated");

    c.falar({ type: "guest", guestName: "temporario" });
    const guest = await c.esperar(
      (m) => m.type === "authenticated" && m.account === false,
    );
    assert.equal(guest.profile.guest, true);

    c.falar({ type: "account:display", displayName: "Outro nome" });
    const error = await c.esperar((m) => m.type === "account:error");
    assert.match(error.message, /Entre com uma conta/i);

    c.falar({ type: "create-room", code: "TROCA", roomName: "Troca" });
    const created = await c.esperar(
      (m) => m.type === "room-created" && m.code === "TROCA",
    );
    assert.equal(created.temporary, true);
  });
});

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

const enviarAvatar = (token, body = PNG, mime = "image/png") =>
  fetch(`http://localhost:${server.port}/conta/avatar`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": mime,
    },
    body,
  });

describe("local avatars", () => {
  it("guest chooses an image and it reaches the room list", async () => {
    const visitante = await client();
    await visitante.esperar((m) => m.type === "auth-config");
    const session = await visitante.esperar((m) => m.type === "session");
    visitante.falar({ type: "guest", guestName: "com-foto" });
    await visitante.esperar((m) => m.type === "authenticated");

    const resposta = await enviarAvatar(session.token);
    assert.equal(resposta.status, 200);
    const { perfil } = await resposta.json();
    assert.match(perfil.avatar, /^\/avatar\/[0-9a-f-]{36}\.png$/);
    assert.equal(perfil.avatarMime, "image/png");
    await visitante.esperar(
      (m) => m.type === "account:profile" && m.profile.avatar === perfil.avatar,
    );

    const imagem = await fetch(
      `http://localhost:${server.port}${perfil.avatar}`,
    );
    assert.equal(imagem.status, 200);
    assert.equal(imagem.headers.get("content-type"), "image/png");
    assert.deepEqual(Buffer.from(await imagem.arrayBuffer()), PNG);

    visitante.falar({ type: "join-room", code: "PATIO" });
    await visitante.esperar(
      (m) => m.type === "room-joined" && m.room.code === "PATIO",
    );

    const observadora = await client();
    await observadora.esperar((m) => m.type === "auth-config");
    observadora.falar({ type: "guest", guestName: "observadora" });
    await observadora.esperar((m) => m.type === "authenticated");
    observadora.falar({ type: "join-room", code: "PATIO" });

    const lista = await observadora.esperar(
      (m) =>
        m.type === "rooms" &&
        m.rooms.some(
          (room) =>
            room.code === "PATIO" &&
            room.participants?.some(
              (person) =>
                person.displayName === "com-foto" &&
                person.avatar === perfil.avatar,
            ),
        ),
    );
    assert.ok(lista);
  });

  it("local account chooses an image and receives the new profile", async () => {
    const conta = await client();
    await conta.esperar((m) => m.type === "auth-config");
    const session = await conta.esperar((m) => m.type === "session");
    conta.falar({
      type: "register",
      username: "fotografo",
      password: "senha-boa-123",
    });
    const auth = await conta.esperar((m) => m.type === "authenticated");
    assert.ok(auth.profile.id);

    const resposta = await enviarAvatar(session.token);
    assert.equal(resposta.status, 200);
    const { perfil } = await resposta.json();
    assert.match(perfil.avatar, /^\/avatar\/[0-9a-f-]{36}\.png$/);

    const atualizado = await conta.esperar(
      (m) => m.type === "account:profile" && m.profile.avatar === perfil.avatar,
    );
    assert.equal(atualizado.profile.id, auth.profile.id);
    assert.equal(atualizado.profile.avatarMime, "image/png");
  });

  it("refuses an image without a valid session", async () => {
    const resposta = await enviarAvatar("nao-existe");
    assert.equal(resposta.status, 401);
  });

  it("refuses a file that is not an accepted image", async () => {
    const visitante = await client();
    await visitante.esperar((m) => m.type === "auth-config");
    const session = await visitante.esperar((m) => m.type === "session");
    visitante.falar({ type: "guest", guestName: "sem-imagem" });
    await visitante.esperar((m) => m.type === "authenticated");
    const resposta = await enviarAvatar(
      session.token,
      Buffer.from("nao e imagem"),
      "text/plain",
    );
    assert.equal(resposta.status, 415);
  });
});
