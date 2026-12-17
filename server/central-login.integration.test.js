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
delete process.env.VERTICE_CENTRAL_ISSUERS;
delete process.env.VERTICE_CENTRAL_URL;
delete process.env.VERTICE_OFFICIAL_THEMES_URL;
delete process.env.VERTICE_OFFICIAL_PROVIDER_URL;
delete process.env.VERTICE_IS_OFFICIAL_SERVER;
const folder = mkdtempSync(join(tmpdir(), "vertice-central-login-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
const { startVerticeServer } = await import("./server.js");

let server;
const sockets = [];

before(async () => {
  server = await startVerticeServer({ port: 0, chat: { dataDir: folder } });
  process.env.VERTICE_OFFICIAL_PROVIDER_URL = server.url;
});

after(async () => {
  for (const socket of sockets) socket.terminate();
  await server.close();
  delete process.env.VERTICE_AUTH;
  delete process.env.VERTICE_JWT_SEGREDO;
  delete process.env.VERTICE_OFFICIAL_PROVIDER_URL;
  rmSync(folder, { recursive: true, force: true });
});

async function http(path, options = {}) {
  const response = await fetch(`${server.url}${path}`, options);
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

async function centralSession() {
  const username = `central-${Math.random().toString(36).slice(2, 8)}`;
  const registered = await http("/api/central/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      usuario: username,
      senha: "senha-central-123",
    }),
  });
  assert.equal(registered.response.status, 201);
  return { ...registered.body, username };
}

async function linkToken(access) {
  const identity = await http("/.well-known/vertice-server");
  const result = await http(
    `/api/central/link-token?aud=${encodeURIComponent(identity.body.server_id)}`,
    { headers: { Authorization: `Bearer ${access}` } },
  );
  assert.equal(result.response.status, 200);
  return result.body.token;
}

async function client() {
  const ws = new WebSocket(`ws://localhost:${server.port}`);
  const received = [];
  sockets.push(ws);
  ws.on("message", (raw) => received.push(JSON.parse(String(raw))));
  await new Promise((resolve) => ws.once("open", resolve));
  const speak = (message) => ws.send(JSON.stringify(message));
  const wait = async (predicate, ms = 5000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const found = [...received].reverse().find(predicate);
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(
      `expected message did not arrive: ${JSON.stringify(received.slice(-8))}`,
    );
  };
  speak({ type: "client", protocol: 2, version: "2.10.1" });
  await wait((message) => message.type === "session");
  return { ws, speak, wait, received };
}

describe("central account login", () => {
  it("creates a local account with the chosen @ and assumes it later", async () => {
    const session = await centralSession();
    const token = await linkToken(session.access);
    const status = await http("/api/account/central/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    assert.equal(status.response.status, 200);
    assert.equal(status.body.linked, false);
    assert.equal(status.body.suggestedHandle, session.username);

    const c = await client();
    c.speak({ type: "login:central", token, handle: "central-local" });
    const auth = await c.wait((message) => message.type === "auth");
    assert.equal(auth.profile.userName, "central-local");
    assert.equal(auth.profile.displayName, session.username.toLowerCase());
    assert.equal(auth.profile.central.subject, session.profile.id);

    const fresh = await linkToken(session.access);
    const linked = await http("/api/account/central/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: fresh }),
    });
    assert.equal(linked.body.linked, true);
    assert.equal(linked.body.handle, "central-local");

    const second = await client();
    second.speak({ type: "login:central", token: fresh });
    const assumed = await second.wait((message) => message.type === "auth");
    assert.equal(assumed.profile.userName, "central-local");

    second.speak({ type: "account:central:unlink" });
    const profile = await second.wait(
      (message) =>
        message.type === "account:profile" && message.profile?.central === null,
    );
    assert.equal(profile.profile.userName, "central-local");
  });

  it("asks for an @ when the account has never been linked here", async () => {
    const session = await centralSession();
    const token = await linkToken(session.access);
    const c = await client();
    c.speak({ type: "login:central", token });
    const error = await c.wait((message) => message.type === "auth-error");
    assert.equal(error.errorCode, "central_handle_required");
  });
});
