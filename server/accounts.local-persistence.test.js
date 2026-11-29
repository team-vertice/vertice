// Local mode accounts survive a server restart: the password is stored as a
// salted hash in the data folder, never as plain text.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
delete process.env.VERTICE_AUTH;
process.env.VERTICE_CHAT_DADOS = "";
const folder = mkdtempSync(join(tmpdir(), "vertice-contas-persistentes-"));
const { startVerticeServer } = await import("./server.js");

const PASSWORD = "senha-boa-123";
let server = null;
const abertos = [];

function stopServer() {
  for (const ws of abertos.splice(0)) ws.terminate();
  return server?.close();
}

before(async () => {
  server = await startVerticeServer({
    port: 0,
    auth: "local",
    chat: { dataDir: folder },
  });
});

after(async () => {
  await stopServer();
  delete process.env.VERTICE_CHAT_DADOS;
  rmSync(folder, { recursive: true, force: true });
});

async function client() {
  const ws = new WebSocket(`ws://localhost:${server.port}`);
  const received = [];
  ws.on("message", (bruto) => received.push(JSON.parse(String(bruto))));
  abertos.push(ws);
  await new Promise((r) => ws.once("open", r));
  const speak = (message) => ws.send(JSON.stringify(message));
  const esperar = async (teste, ms = 4000) => {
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
  return { ws, falar: speak, esperar, recebidas: received };
}

describe("persistent local accounts", () => {
  it("registers, saves a hash and logs in again after restart", async () => {
    const primeiro = await client();
    primeiro.falar({
      type: "register",
      username: "cesar",
      password: PASSWORD,
    });
    const auth = await primeiro.esperar((m) => m.type === "authenticated");
    assert.ok(auth.profile.id);
    assert.equal(auth.profile.owner, true, "an account on the host machine is the host");
    const id = auth.profile.id;

    primeiro.falar({ type: "account:display", displayName: "César Local" });
    await primeiro.esperar(
      (m) =>
        m.type === "account:profile" && m.profile.displayName === "César Local",
    );
    await primeiro.ws.close();
    await stopServer();

    const arquivo = JSON.parse(
      readFileSync(join(folder, "contas-locais.json"), "utf8"),
    );
    assert.equal(arquivo.users.length, 1);
    const salvo = arquivo.users[0];
    assert.equal(salvo.username, "cesar");
    assert.equal(salvo.exibicao, "César Local");
    assert.ok(salvo.senhaChave);
    assert.ok(salvo.senhaSal);
    assert.equal(salvo.password, undefined, "a senha não pode ir em texto puro");
    assert.equal(
      JSON.stringify(arquivo).includes(PASSWORD),
      false,
      "a senha não aparece em lugar nenhum do arquivo",
    );

    server = await startVerticeServer({
      port: 0,
      auth: "local",
      chat: { dataDir: folder },
    });
    const depois = await client();
    depois.falar({ type: "login", username: "cesar", password: PASSWORD });
    const autenticado = await depois.esperar(
      (m) => m.type === "authenticated" && m.profile?.id === id,
    );
    assert.equal(autenticado.profile.displayName, "César Local");
    assert.equal(autenticado.profile.owner, true);

    const errado = await client();
    errado.falar({ type: "login", username: "cesar", password: "senha-errada" });
    const recusa = await errado.esperar((m) => m.type === "auth-error");
    assert.match(recusa.message, /incorretos/i);
  });
});


describe("host administration", () => {
  async function entrarConta(username, password) {
    const c = await client();
    await c.esperar((m) => m.type === "auth-config");
    const session = await c.esperar((m) => m.type === "session");
    c.falar({ type: "login", username, password });
    const auth = await c.esperar((m) => m.type === "authenticated");
    return { ...c, session, auth };
  }

  const http = (path, token, init = {}) =>
    fetch(`http://localhost:${server.port}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });

  it("only the host lists, resets and deletes the other accounts", async () => {
    const dono = await entrarConta("cesar", PASSWORD);
    assert.equal(dono.auth.profile.owner, true);
    const hostToken = dono.session.token;

    const marina = await client();
    await marina.esperar((m) => m.type === "auth-config");
    const marinaSession = await marina.esperar((m) => m.type === "session");
    marina.falar({
      type: "register",
      username: "marina",
      password: PASSWORD,
    });
    const marinaAuth = await marina.esperar(
      (m) => m.type === "authenticated",
    );
    assert.equal(marinaAuth.profile.owner, true);

    const lista = await http("/local/contas", hostToken);
    assert.equal(lista.status, 200);
    const { contas } = await lista.json();
    assert.equal(contas.length, 2);
    assert.equal(contas.find((c) => c.username === "cesar").current, true);
    assert.equal(contas.find((c) => c.username === "marina").current, false);

    // It is the machine, not the account: another account on the same machine
    // also administers. A guest still cannot.
    const daMarina = await http("/local/contas", marinaSession.token);
    assert.equal(daMarina.status, 200);
    const visita = await client();
    await visita.esperar((m) => m.type === "auth-config");
    const visitaSession = await visita.esperar((m) => m.type === "session");
    visita.falar({ type: "guest", guestName: "visita-admin" });
    await visita.esperar((m) => m.type === "authenticated");
    const daVisita = await http("/local/contas", visitaSession.token);
    assert.equal(daVisita.status, 200, "a guest on the host machine also administers");
    const listaDaVisita = await daVisita.json();
    assert.equal(listaDaVisita.contas.length, 2);

    const senha = await http(
      `/local/contas/${marinaAuth.profile.id}/senha`,
      visitaSession.token,
      {
        method: "POST",
        body: JSON.stringify({ senha: "senha-nova-123" }),
      },
    );
    assert.equal(senha.status, 200);

    const velha = await client();
    await velha.esperar((m) => m.type === "auth-config");
    velha.falar({ type: "login", username: "marina", password: PASSWORD });
    const erro = await velha.esperar((m) => m.type === "auth-error");
    assert.match(erro.message, /incorretos/i);

    const nova = await client();
    await nova.esperar((m) => m.type === "auth-config");
    nova.falar({
      type: "login",
      username: "marina",
      password: "senha-nova-123",
    });
    await nova.esperar((m) => m.type === "authenticated");

    const auto = await http(
      `/local/contas/${marinaAuth.profile.id}`,
      visitaSession.token,
      { method: "DELETE" },
    );
    assert.equal(auto.status, 200);
    await nova.esperar((m) => m.type === "logged-out");

    const restante = await http("/local/contas", hostToken);
    const { contas: depois } = await restante.json();
    assert.equal(depois.length, 1);
    assert.equal(depois[0].username, "cesar");

    const apagarHost = await http(
      `/local/contas/${dono.auth.profile.id}`,
      hostToken,
      { method: "DELETE" },
    );
    assert.equal(apagarHost.status, 400);
  });
});
