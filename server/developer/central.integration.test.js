// "Entrar com Vértice" in the developer panel: the panel starts a PKCE
// request, the official window returns a one-time code, the panel redeems it
// with the official provider, verifies the signed link token and opens a
// panel session for the linked/created local account.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { createHostIdentity } from "../host-identity.js";

delete process.env.DATABASE_URL;
delete process.env.VERTICE_CHAT_S3_ENDPOINT;
delete process.env.VERTICE_ADMIN_PORT;
delete process.env.VERTICE_DEVELOPER_PORT;
delete process.env.VERTICE_DEVELOPER_HOST;
delete process.env.VERTICE_DEVELOPER_HOSTS;
delete process.env.GOOGLE_CLIENT_ID;
delete process.env.VERTICE_CONVIDADOS;
delete process.env.VERTICE_DONO;
delete process.env.VERTICE_CENTRAL_ISSUERS;
delete process.env.VERTICE_CENTRAL_URL;
delete process.env.VERTICE_OFFICIAL_THEMES_URL;
delete process.env.VERTICE_OFFICIAL_PROVIDER_URL;
delete process.env.VERTICE_IS_OFFICIAL_SERVER;

const folder = mkdtempSync(join(tmpdir(), "vertice-panel-central-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
process.env.VERTICE_DEVELOPER_PORT = "0";
process.env.VERTICE_DEVELOPER_HOST = "127.0.0.1";
process.env.VERTICE_DEVELOPER_HOSTS = "localhost,127.0.0.1";

const issuerIdentity = createHostIdentity({ folder: join(folder, "issuer") });
let fakeUrl = "";
let expected = null;
const issuer = createServer((request, response) => {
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

const { startVerticeServer } = await import("../server.js");

let server;
let panelBase;
let mainBase;
let serverId;

before(async () => {
  server = await startVerticeServer({
    port: 0,
    chat: { dataDir: folder },
  });
  assert.ok(server.developer?.port, "developer panel started on port 0");
  panelBase = `http://127.0.0.1:${server.developer.port}`;
  mainBase = `http://localhost:${server.port}`;
  const identity = await (await fetch(`${mainBase}/.well-known/vertice-server`)).json();
  serverId = identity.server_id;
  const registered = await fetch(`${mainBase}/api/central/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      usuario: "dono-painel",
      senha: "senha-central-123",
    }),
  });
  assert.equal(registered.status, 201);
});

after(async () => {
  await server.close();
  await new Promise((resolve) => issuer.close(resolve));
  delete process.env.VERTICE_AUTH;
  delete process.env.VERTICE_JWT_SEGREDO;
  delete process.env.VERTICE_DEVELOPER_PORT;
  delete process.env.VERTICE_DEVELOPER_HOST;
  delete process.env.VERTICE_DEVELOPER_HOSTS;
  delete process.env.VERTICE_OFFICIAL_PROVIDER_URL;
  rmSync(folder, { recursive: true, force: true });
});

async function panel(path, { method = "GET", json, cookie, csrf = true } = {}) {
  const headers = {};
  if (csrf) headers["x-vertice-developer"] = "1";
  if (cookie) headers.cookie = cookie;
  if (json !== undefined) headers["content-type"] = "application/json";
  return fetch(`${panelBase}${path}`, {
    method,
    headers,
    body: json !== undefined ? JSON.stringify(json) : undefined,
  });
}

async function begin(subject, username, name) {
  const response = await panel("/api/central/start", {
    method: "POST",
    json: { lang: "pt" },
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.state.length > 20, true);
  const parsed = new URL(body.url);
  assert.equal(parsed.origin, fakeUrl);
  assert.equal(parsed.pathname, "/central");
  assert.equal(parsed.searchParams.get("target"), serverId);
  assert.equal(parsed.searchParams.get("origin"), panelBase);
  assert.equal(parsed.searchParams.get("mode"), "login");
  assert.equal(parsed.searchParams.get("state"), body.state);
  assert.match(parsed.searchParams.get("challenge") ?? "", /^[A-Za-z0-9_-]{43}$/);
  const code = `code-${Math.random().toString(36).slice(2)}`;
  expected = {
    target: parsed.searchParams.get("target"),
    challenge: parsed.searchParams.get("challenge"),
    code,
    subject,
    username,
    name,
  };
  return { state: body.state, code };
}

describe("developer panel central login", () => {
  it("asks for a @ on first login, then reuses the linked account", async () => {
    const first = await begin(
      "central-panel-subject",
      "central-painel",
      "Central Painel",
    );
    const completed = await panel("/api/central/complete", {
      method: "POST",
      json: { state: first.state, code: first.code },
    });
    assert.equal(completed.status, 200);
    assert.equal(completed.headers.get("set-cookie"), null);
    const challenge = await completed.json();
    assert.equal(challenge.linked, false);
    assert.equal(challenge.needsHandle, true);
    assert.equal(challenge.suggestedHandle, "central-painel");
    assert.equal(challenge.displayName, "Central Painel");
    assert.ok(challenge.continuation);

    // Invalid @ and an already used local @ keep the pending central login.
    const short = await panel("/api/central/handle", {
      method: "POST",
      json: { continuation: challenge.continuation, handle: "x" },
    });
    assert.equal(short.status, 400);
    assert.equal((await short.json()).needsHandle, true);

    const taken = await panel("/api/central/handle", {
      method: "POST",
      json: { continuation: challenge.continuation, handle: "dono-painel" },
    });
    assert.equal(taken.status, 409);
    assert.equal((await taken.json()).codigo, "conflito");

    const created = await panel("/api/central/handle", {
      method: "POST",
      json: { continuation: challenge.continuation, handle: "painel-dev" },
    });
    assert.equal(created.status, 200);
    const setCookie = created.headers.get("set-cookie") ?? "";
    assert.match(setCookie, /vertice_developer=/);
    const cookie = setCookie.split(";")[0];
    const body = await created.json();
    assert.equal(body.authenticated, true);
    assert.equal(body.account.username, "painel-dev");
    assert.equal(body.account.displayName, "Central Painel");
    assert.equal(body.account.isAdmin, false);
    assert.equal(body.canSubmit, false);
    assert.equal(body.developer, null);

    const session = await panel("/api/session", { cookie });
    assert.equal(session.status, 200);
    assert.equal((await session.json()).account.username, "painel-dev");

    // The same official account now logs in directly, without asking for @.
    const second = await begin(
      "central-panel-subject",
      "central-painel",
      "Central Painel",
    );
    const repeated = await panel("/api/central/complete", {
      method: "POST",
      json: { state: second.state, code: second.code },
    });
    assert.equal(repeated.status, 200);
    const secondCookie = (repeated.headers.get("set-cookie") ?? "").split(";")[0];
    assert.match(secondCookie, /vertice_developer=/);
    const repeatedBody = await repeated.json();
    assert.equal(repeatedBody.authenticated, true);
    assert.equal(repeatedBody.account.username, "painel-dev");
    const again = await panel("/api/session", { cookie: secondCookie });
    assert.equal(again.status, 200);
    assert.equal((await again.json()).account.username, "painel-dev");
  });

  it("requires the panel CSRF header and rejects bad or expired codes", async () => {
    const noCsrf = await panel("/api/central/start", {
      method: "POST",
      json: { lang: "pt" },
      csrf: false,
    });
    assert.equal(noCsrf.status, 403);

    const started = await begin(
      "central-panel-other",
      "central-other",
      "Central Other",
    );
    expected = { ...expected, code: "the-real-code" };
    const bad = await panel("/api/central/complete", {
      method: "POST",
      json: { state: started.state, code: started.code },
    });
    assert.equal(bad.status, 502);
    const badBody = await bad.json();
    assert.equal(badBody.codigo, "central");

    // The state is single-use even after a failed exchange.
    const replay = await panel("/api/central/complete", {
      method: "POST",
      json: { state: started.state, code: started.code },
    });
    assert.equal(replay.status, 410);
    assert.equal((await replay.json()).codigo, "central-expired");

    const unknown = await panel("/api/central/handle", {
      method: "POST",
      json: { continuation: "unknown-continuation", handle: "someone" },
    });
    assert.equal(unknown.status, 410);
  });
});
