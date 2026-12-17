import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { verifyHostDocument, verifyLinkToken } from "./host-identity.js";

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
const folder = mkdtempSync(join(tmpdir(), "vertice-central-server-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
const { startVerticeServer } = await import("./server.js");

let server;

before(async () => {
  server = await startVerticeServer({ port: 0, chat: { dataDir: folder } });
  process.env.VERTICE_OFFICIAL_PROVIDER_URL = server.url;
});

after(async () => {
  await server.close();
  delete process.env.VERTICE_AUTH;
  delete process.env.VERTICE_JWT_SEGREDO;
  delete process.env.VERTICE_OFFICIAL_PROVIDER_URL;
  rmSync(folder, { recursive: true, force: true });
});

async function request(path, options = {}) {
  const response = await fetch(`${server.url}${path}`, options);
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

describe("central account identity", () => {
  it("publishes a signed host identity and the official catalog", async () => {
    const { response, body } = await request("/.well-known/vertice-server");
    assert.equal(response.status, 200);
    assert.equal(body.official, true);
    assert.match(body.server_id, /^srv_[0-9A-Z]{10}$/);
    assert.equal(verifyHostDocument(body), true);

    const themes = await request("/api/themes/official");
    assert.equal(themes.response.status, 200);
    assert.ok(themes.body.themes.length > 0);
    assert.ok(themes.body.packs.length > 0);

    const page = await fetch(`${server.url}/central?target=srv_ABCDEFGHIJ`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type"), /text\/html/);
    const html = await page.text();
    assert.match(html, /vertice-central-link/);
    // The window recognizes the regular session already open on this origin.
    assert.match(html, /APP_SESSION_KEY/);
    assert.match(html, /restoreAppSession/);
    assert.match(html, /enterTitle/);
  });

  it("registers a central account, issues a link token and records the link", async () => {
    const registered = await request("/api/central/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        usuario: "central-user",
        senha: "senha-central-123",
      }),
    });
    assert.equal(registered.response.status, 201);
    const access = registered.body.access;
    assert.ok(access);

    const login = await request("/api/central/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        usuario: "central-user",
        senha: "senha-central-123",
      }),
    });
    assert.equal(login.response.status, 200);
    assert.ok(login.body.access);

    const identity = await request("/.well-known/vertice-server");
    const linkToken = await request(
      `/api/central/link-token?aud=${encodeURIComponent(identity.body.server_id)}`,
      { headers: { Authorization: `Bearer ${access}` } },
    );
    assert.equal(linkToken.response.status, 200);
    assert.ok(linkToken.body.token);

    const linked = await request("/api/account/central/link", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${access}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token: linkToken.body.token }),
    });
    assert.equal(linked.response.status, 200);
    assert.equal(linked.body.linked, true);
    assert.equal(linked.body.provider.startsWith("vertice:"), true);

    const recorded = await request("/api/central/links", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${access}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        server_id: identity.body.server_id,
        server_url: server.url,
        server_name: identity.body.name,
        handle: "central-user",
      }),
    });
    assert.equal(recorded.response.status, 201);
    assert.equal(recorded.body.link.server_id, identity.body.server_id);

    const list = await request("/api/central/links", {
      headers: { Authorization: `Bearer ${access}` },
    });
    assert.equal(list.response.status, 200);
    assert.equal(list.body.links.length, 1);
    assert.equal(list.body.links[0].handle, "central-user");
  });

  it("recognizes the regular session without rotating its refresh", async () => {
    const login = await request("/api/central/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        usuario: "central-user",
        senha: "senha-central-123",
      }),
    });
    assert.equal(login.response.status, 200);
    assert.ok(login.body.refresh);

    const blocked = await request("/api/central/session", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil.example",
      },
      body: JSON.stringify({ refresh: login.body.refresh }),
    });
    assert.equal(blocked.response.status, 403);

    const first = await request("/api/central/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh: login.body.refresh }),
    });
    assert.equal(first.response.status, 200);
    assert.ok(first.body.access);
    assert.equal(first.body.profile.userName, "central-user");

    // A second read with the same refresh proves that the first one did not
    // consume it; the regular client keeps working.
    const second = await request("/api/central/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh: login.body.refresh }),
    });
    assert.equal(second.response.status, 200);
    assert.ok(second.body.access);

    const renewed = await request("/api/central/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh: login.body.refresh }),
    });
    assert.equal(renewed.response.status, 200);
    assert.notEqual(renewed.body.refresh, login.body.refresh);
  });

  it("issues a one-time code and exchanges it for a signed link token", async () => {
    const login = await request("/api/central/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        usuario: "central-user",
        senha: "senha-central-123",
      }),
    });
    assert.equal(login.response.status, 200);
    const identity = await request("/.well-known/vertice-server");
    const verifier = "a-verifier-that-stays-on-the-community-server";
    const challenge = Buffer.from(
      createHash("sha256").update(verifier).digest(),
    ).toString("base64url");
    const authorized = await request("/api/central/authorize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${login.body.access}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        target: identity.body.server_id,
        origin: server.url,
        state: "state-1",
        challenge,
      }),
    });
    assert.equal(authorized.response.status, 200);
    assert.ok(authorized.body.code);

    const exchanged = await request("/api/central/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: authorized.body.code,
        verifier,
        target: identity.body.server_id,
      }),
    });
    assert.equal(exchanged.response.status, 200);
    assert.ok(exchanged.body.token);
    const payload = verifyLinkToken(
      exchanged.body.token,
      identity.body.public_key,
      { audience: identity.body.server_id },
    );
    assert.equal(payload.sub, login.body.profile.id);
    assert.equal(payload.username, "central-user");

    const replay = await request("/api/central/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: authorized.body.code,
        verifier,
        target: identity.body.server_id,
      }),
    });
    assert.equal(replay.response.status, 400);
  });

  it("rejects a central token for another audience", async () => {
    const registered = await request("/api/central/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        usuario: "central-user",
        senha: "senha-central-123",
      }),
    });
    const token = await request(
      "/api/central/link-token?aud=srv_AAAAAAAAAA",
      { headers: { Authorization: `Bearer ${registered.body.access}` } },
    );
    const linked = await request("/api/account/central/link", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${registered.body.access}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token: token.body.token }),
    });
    assert.equal(linked.response.status, 401);
  });
});
