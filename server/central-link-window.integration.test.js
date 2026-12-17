import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";
import { createHostIdentity } from "./host-identity.js";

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
const folder = mkdtempSync(join(tmpdir(), "vertice-central-window-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";

let fakeUrl = "";
const { startVerticeServer } = await import("./server.js");

let server;
let issuer;
let issuerIdentity;
let expected = null;
const sockets = [];

before(async () => {
  issuerIdentity = createHostIdentity({ folder: join(folder, "issuer") });
  issuer = createServer((request, response) => {
    if (
      request.url === "/.well-known/vertice-server" &&
      request.method === "GET"
    ) {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(issuerIdentity.doc(fakeUrl)));
      return;
    }
    if (request.url === "/api/central/token" && request.method === "POST") {
      const chunks = [];
      request.on("data", (chunk) => chunks.push(chunk));
      request.on("end", () => {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        const challenge = Buffer.from(
          createHash("sha256").update(String(body.verifier ?? "")).digest(),
        ).toString("base64url");
        if (
          !expected ||
          body.code !== expected.code ||
          body.target !== expected.target ||
          challenge !== expected.challenge
        ) {
          response.writeHead(400, { "Content-Type": "application/json" });
          response.end(JSON.stringify({ error: "invalid code" }));
          return;
        }
        const token = issuerIdentity.linkToken({
          issuerUrl: fakeUrl,
          audience: body.target,
          subject: expected.subject,
          username: expected.username,
          name: expected.name,
        });
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ token: token.token }));
      });
      return;
    }
    response.writeHead(404).end();
  });
  await new Promise((resolve) => issuer.listen(0, "127.0.0.1", resolve));
  fakeUrl = `http://127.0.0.1:${issuer.address().port}`;
  process.env.VERTICE_OFFICIAL_PROVIDER_URL = fakeUrl;
  server = await startVerticeServer({ port: 0, chat: { dataDir: folder } });
});

after(async () => {
  for (const socket of sockets) socket.terminate();
  await server.close();
  await new Promise((resolve) => issuer.close(resolve));
  delete process.env.VERTICE_AUTH;
  delete process.env.VERTICE_JWT_SEGREDO;
  delete process.env.VERTICE_OFFICIAL_PROVIDER_URL;
  rmSync(folder, { recursive: true, force: true });
});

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
  speak({ type: "client", protocol: 2, version: "2.14.0" });
  await wait((message) => message.type === "session");
  return { ws, speak, wait, received };
}

function prepared(url, subject, username, name) {
  const parsed = new URL(url);
  expected = {
    target: parsed.searchParams.get("target"),
    challenge: parsed.searchParams.get("challenge"),
    code: `code-${Math.random().toString(36).slice(2)}`,
    subject,
    username,
    name,
  };
  return { state: parsed.searchParams.get("state"), code: expected.code };
}

async function http(path, options = {}) {
  const response = await fetch(`${server.url}${path}`, options);
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

describe("central link window", () => {
  it("links an existing local account through a one-time code", async () => {
    const ws = await client();
    ws.speak({
      type: "register",
      username: "local-link",
      password: "senha-local-123",
    });
    const auth = await ws.wait((message) => message.type === "auth");
    const started = await http("/api/account/central/start", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${auth.access}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ mode: "link", lang: "pt" }),
    });
    assert.equal(started.response.status, 200);
    assert.equal(new URL(started.body.url).origin, fakeUrl);
    const grant = prepared(
      started.body.url,
      "central-link-subject",
      "central-link",
      "Central Link",
    );
    const completed = await http("/api/account/central/complete", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${auth.access}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ state: grant.state, code: grant.code }),
    });
    assert.equal(completed.response.status, 200);
    assert.equal(completed.body.linked, true);
    assert.equal(completed.body.displayName, "Central Link");
    assert.equal(completed.body.provider.startsWith("vertice:"), true);

    const profile = await ws.wait(
      (message) =>
        message.type === "account:profile" &&
        message.profile?.central?.subject === "central-link-subject",
    );
    assert.equal(profile.profile.userName, "local-link");

    const replay = await http("/api/account/central/complete", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${auth.access}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ state: grant.state, code: grant.code }),
    });
    assert.equal(replay.response.status, 410);
  });

  it("returns the token for a new account and logs in with the chosen @", async () => {
    const started = await http("/api/account/central/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "login", lang: "pt" }),
    });
    assert.equal(started.response.status, 200);
    const grant = prepared(
      started.body.url,
      "central-login-subject",
      "central-login",
      "Central Login",
    );
    const completed = await http("/api/account/central/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state: grant.state, code: grant.code }),
    });
    assert.equal(completed.response.status, 200);
    assert.equal(completed.body.linked, false);
    assert.equal(completed.body.suggestedHandle, "central-login");
    assert.ok(completed.body.token);

    const ws = await client();
    ws.speak({
      type: "login:central",
      token: completed.body.token,
      handle: "central-window",
    });
    const auth = await ws.wait(
      (message) =>
        message.type === "auth" &&
        message.profile?.central?.subject === "central-login-subject",
    );
    assert.equal(auth.profile.userName, "central-window");
    assert.equal(auth.profile.displayName, "Central Login");
  });
});
