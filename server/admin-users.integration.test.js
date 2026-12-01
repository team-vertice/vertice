// End-to-end: the real server wires the accounts module into the admin panel.
// Registers two accounts over the wire, edits name/login/password through the
// panel API, and checks that the old password stops working and the live
// session is closed.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
delete process.env.VERTICE_CHAT_S3_ENDPOINT;
process.env.VERTICE_CHAT_DADOS = mkdtempSync(join(tmpdir(), "vertice-admin-users-"));
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
process.env.VERTICE_ADMIN_PORT = "0";
process.env.VERTICE_ADMIN_SENHA = "segredo-admin";
const folder = process.env.VERTICE_CHAT_DADOS;
const { startVerticeServer } = await import("./server.js");

let server;
let base;
const sockets = [];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function client() {
  const ws = new WebSocket(`ws://localhost:${server.port}`);
  const received = [];
  ws.on("message", (raw) => received.push(JSON.parse(String(raw))));
  sockets.push(ws);
  await new Promise((resolve) => ws.once("open", resolve));
  const send = (message) => ws.send(JSON.stringify(message));
  const expect = async (predicate, timeout = 5000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const found = [...received].reverse().find(predicate);
      if (found) return found;
      await wait(20);
    }
    throw new Error(
      `expected message did not arrive; last: ${received
        .slice(-8)
        .map((message) => message.type)
        .join(",")}`,
    );
  };
  send({ type: "client", protocol: 2, version: "2.10.1" });
  await expect((message) => message.type === "auth-config");
  return { ws, send, expect, received };
}

async function register(username, password = "senha-boa-123") {
  const person = await client();
  person.send({ type: "register", username, password });
  const auth = await person.expect((message) => message.type === "auth");
  await person.expect((message) => message.type === "authenticated");
  return { ...person, auth };
}

const adminHeaders = {
  authorization:
    "Basic " + Buffer.from("admin:segredo-admin").toString("base64"),
};

async function admin(path, init = {}) {
  return fetch(base + path, {
    ...init,
    headers: { ...adminHeaders, ...init.headers },
  });
}

before(async () => {
  server = await startVerticeServer({ port: 0, chat: { dataDir: folder } });
  assert.ok(server.painel, "admin panel should be open");
  base = `http://127.0.0.1:${server.painel.port}`;
});

after(async () => {
  for (const ws of sockets) ws.terminate();
  await server.close();
  rmSync(folder, { recursive: true, force: true });
  delete process.env.VERTICE_ADMIN_PORT;
  delete process.env.VERTICE_ADMIN_SENHA;
  delete process.env.VERTICE_AUTH;
  delete process.env.VERTICE_JWT_SEGREDO;
});

describe("users in the admin panel, end to end", () => {
  let ana;

  before(async () => {
    await register("dono");
    ana = await register("ana", "senha-ana-123");
  });

  it("lists accounts without password material", async () => {
    const resposta = await admin("/api/usuarios");
    assert.equal(resposta.status, 200);
    const { usuarios } = await resposta.json();
    assert.equal(usuarios.length, 2);
    assert.ok(usuarios.some((user) => user.usuario === "dono" && user.dono));
    const membro = usuarios.find((user) => user.usuario === "ana");
    assert.ok(membro);
    assert.equal("hash" in membro, false);
    assert.equal("sal" in membro, false);
  });

  it("edits the display name and login", async () => {
    const resposta = await admin(`/api/usuarios/${ana.auth.profile.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-vertice-admin": "1" },
      body: JSON.stringify({ exibicao: "Ana Maria", usuario: "ana-maria" }),
    });
    assert.equal(resposta.status, 200);
    const { usuario } = await resposta.json();
    assert.equal(usuario.usuario, "ana-maria");
    assert.equal(usuario.exibicao, "Ana Maria");
  });

  it("resets the password, closes the live session and swaps the credential", async () => {
    const id = ana.auth.profile.id;
    const resposta = await admin(`/api/usuarios/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-vertice-admin": "1" },
      body: JSON.stringify({ senha: "nova-senha-456" }),
    });
    assert.equal(resposta.status, 200);
    await ana.expect((message) => message.type === "session-expired");

    const antigo = await client();
    antigo.send({
      type: "login",
      username: "ana-maria",
      password: "senha-ana-123",
    });
    await antigo.expect((message) => message.type === "auth-error");

    const novo = await client();
    novo.send({
      type: "login",
      username: "ana-maria",
      password: "nova-senha-456",
    });
    const auth = await novo.expect((message) => message.type === "auth");
    assert.equal(auth.profile.userName, "ana-maria");
  });
});
