// Mode published by the real interface: uploads the real server, with WebSocket and HTTP, and
// proves that JWT protects the routes, which roles are worth at the time and that the local
// mode remains without charge.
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
delete process.env.VERTICE_SENHA_MINIMA;
delete process.env.VERTICE_ACESSO_MIN;
delete process.env.VERTICE_REFRESH_DIAS;
delete process.env.VERTICE_CONVIDADO_HORAS;
const folder = mkdtempSync(join(tmpdir(), "vertice-contas-server-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
const { startVerticeServer } = await import("./server.js");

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
  speak({ type: "client", protocol: 1, version: "teste" });
  await esperar((m) => m.type === "auth-config");
  return { ws, falar: speak, esperar, recebidas: received };
}

async function registrar(name, password = "senha-boa-123") {
  const c = await client();
  c.falar({ type: "register", username: name, password: password });
  const auth = await c.esperar((m) => m.type === "auth");
  await c.esperar((m) => m.type === "authenticated");
  return { ...c, auth };
}

describe("published server", () => {
  it("announces server mode with Google off due to missing client id", async () => {
    const c = await client();
    const config = c.recebidas.find((m) => m.type === "auth-config");
    assert.equal(config.modo, "servidor");
    assert.equal(config.cargos, true);
    assert.equal(config.google, false);
    assert.equal(config.convidados, true);
  });

  it("first account is Owner; the second starts as Member", async () => {
    const owner = await registrar("dono");
    assert.equal(owner.auth.profile.owner, true);
    const marina = await registrar("marina");
    assert.equal(marina.auth.profile.owner, false);
    assert.deepEqual(
      marina.auth.profile.roles.map((role) => role.id),
      ["membro"],
    );
  });

  it("the Owner creates a role, assigns it, and the member can then moderate", async () => {
    const owner = await client();
    owner.falar({ type: "login", username: "dono", password: "senha-boa-123" });
    const authDono = await owner.esperar((m) => m.type === "auth");
    const marina = await client();
    marina.falar({
      type: "login",
      username: "marina",
      password: "senha-boa-123",
    });
    const authMarina = await marina.esperar((m) => m.type === "auth");

    owner.falar({
      type: "role:create",
      name: "DJ",
      color: "#c7f277",
      permissions: ["moderar_chat"],
    });
    const list = await owner.esperar(
      (m) => m.type === "role:listed" && m.roles.some((c) => c.name === "DJ"),
    );
    const dj = list.roles.find((c) => c.name === "DJ");

    owner.falar({
      type: "member:assign",
      accountId: authMarina.profile.id,
      roleId: dj.id,
    });
    const perfil = await marina.esperar(
      (m) =>
        m.type === "account:profile" &&
        m.profile.permissions.includes("moderar_chat"),
    );
    assert.equal(perfil.profile.roles[0].name, "DJ");

    // The Owner's JWT remains valid and so does Marina's (permissions are resolved on the
    // server, not in the token).
    assert.ok(authDono.access);
    assert.ok(authMarina.access);
  });

  it("those without permission receive conta:erro", async () => {
    const marina = await client();
    marina.falar({
      type: "login",
      username: "marina",
      password: "senha-boa-123",
    });
    await marina.esperar((m) => m.type === "auth");
    marina.falar({
      type: "role:remove",
      id: "administrador",
    });
    const error = await marina.esperar((m) => m.type === "account:error");
    assert.equal(error.errorCode, "permissao");
  });

  it("HTTP: upload without JWT is 401; unknown /api is 404 JSON", async () => {
    const base = `http://localhost:${server.port}`;
    const semToken = await fetch(`${base}/chat/arquivos`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "x",
    });
    assert.equal(semToken.status, 401);

    const semEfeito = await fetch(`${base}/efeitos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(semEfeito.status, 401);

    const desconhecida = await fetch(`${base}/api/nao-existe`);
    assert.equal(desconhecida.status, 404);
    assert.match(desconhecida.headers.get("content-type"), /application\/json/);

    const downloads = await fetch(`${base}/api/downloads`);
    assert.equal(downloads.status, 200);
    assert.equal(downloads.headers.get("access-control-allow-origin"), "*");
  });

  it("HTTP: a valid JWT passes upload authentication", async () => {
    const gabi = await registrar("gabi");
    gabi.falar({ type: "join-room", code: "PATIO" });
    await gabi.esperar((m) => m.type === "room-joined");
    const resposta = await fetch(`http://localhost:${server.port}/chat/arquivos`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${gabi.auth.access}`,
        "Content-Type": "text/plain",
        "X-Vertice-Nome": "teste.txt",
      },
      body: "x",
    });
    assert.equal(resposta.status, 201);
  });
});
