import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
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
const folder = mkdtempSync(join(tmpdir(), "vertice-central-local-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "local";
const { startVerticeServer } = await import("./server.js");

let server;
let issuer;
let issuerUrl;
let issuerIdentity;
let expected = null;
const sockets = [];

before(async () => {
  server = await startVerticeServer({
    port: 0,
    auth: "local",
    chat: { dataDir: folder },
  });
  issuerIdentity = createHostIdentity({ folder: join(folder, "issuer") });
  issuer = createServer((request, response) => {
    if (request.url === "/.well-known/vertice-server") {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(issuerIdentity.doc(issuerUrl)));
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
          issuerUrl,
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
  issuerUrl = `http://127.0.0.1:${issuer.address().port}`;
  process.env.VERTICE_OFFICIAL_PROVIDER_URL = issuerUrl;
});

after(async () => {
  for (const socket of sockets) socket.terminate();
  await server.close();
  await new Promise((resolve) => issuer.close(resolve));
  delete process.env.VERTICE_AUTH;
  delete process.env.VERTICE_OFFICIAL_PROVIDER_URL;
  rmSync(folder, { recursive: true, force: true });
});

async function localClient() {
  const ws = new WebSocket(`ws://localhost:${server.port}`);
  const received = [];
  sockets.push(ws);
  ws.on("message", (raw) => received.push(JSON.parse(String(raw))));
  await new Promise((resolve) => ws.once("open", resolve));
  const speak = (message) => ws.send(JSON.stringify(message));
  const wait = async (predicate, ms = 4000) => {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      const found = [...received].reverse().find(predicate);
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("message not received");
  };
  speak({ type: "client", protocol: 2, version: "2.10.1" });
  const session = await wait((message) => message.type === "session");
  return { ws, speak, wait, session, received };
}

function prepareWindow(started, subject, username, name) {
  const url = new URL(started.url);
  expected = {
    target: url.searchParams.get("target"),
    challenge: url.searchParams.get("challenge"),
    code: `code-${Math.random().toString(36).slice(2)}`,
    subject,
    username,
    name,
  };
  return { state: started.state, code: expected.code };
}

describe("local account central link", () => {
  it("links a local account and persists the central identity", async () => {
    const client = await localClient();
    client.speak({
      type: "register",
      username: "local-user",
      password: "senha-local-123",
    });
    await client.wait((message) => message.type === "authenticated");

    const identity = await fetch(
      `${server.url}/.well-known/vertice-server`,
    ).then((response) => response.json());
    const link = issuerIdentity.linkToken({
      issuerUrl,
      audience: identity.server_id,
      subject: "central-account-1",
      username: "central-user",
      name: "Central User",
    });

    const response = await fetch(`${server.url}/api/account/central/link`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${client.session.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token: link.token }),
    });
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.linked, true);
    assert.equal(body.subject, "central-account-1");

    const profile = await client.wait(
      (message) =>
        message.type === "account:profile" &&
        message.profile?.central?.subject === "central-account-1",
    );
    assert.equal(profile.profile.central.provider.startsWith("vertice:"), true);

    client.speak({ type: "account:username", username: "local-renamed" });
    const renamed = await client.wait(
      (message) =>
        message.type === "account:profile" &&
        message.profile?.userName === "local-renamed",
    );
    assert.equal(renamed.profile.central?.subject, "central-account-1");

    const stored = JSON.parse(
      readFileSync(join(folder, "contas-locais.json"), "utf8"),
    );
    const row = stored.users.find((item) => item.username === "local-renamed");
    assert.equal(row.central.subject, "central-account-1");
  });

  it("creates a local account from a central login with the chosen @", async () => {
    const client = await localClient();
    const identity = await fetch(
      `${server.url}/.well-known/vertice-server`,
    ).then((response) => response.json());
    const link = issuerIdentity.linkToken({
      issuerUrl,
      audience: identity.server_id,
      subject: "central-account-2",
      username: "new-central",
      name: "New Central",
    });
    client.speak({
      type: "login:central",
      token: link.token,
      handle: "central-new",
    });
    const auth = await client.wait(
      (message) =>
        message.type === "authenticated" &&
        message.profile?.central?.subject === "central-account-2",
    );
    assert.equal(auth.profile.userName, "central-new");
    assert.equal(auth.profile.displayName, "New Central");
  });

  it("links a local account through the official window code", async () => {
    const client = await localClient();
    client.speak({
      type: "register",
      username: "window-local",
      password: "senha-local-123",
    });
    await client.wait((message) => message.type === "authenticated");

    const started = await fetch(`${server.url}/api/account/central/start`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${client.session.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ mode: "link", lang: "pt" }),
    }).then((response) => response.json());
    const grant = prepareWindow(
      started,
      "central-window-local",
      "central-window",
      "Central Window",
    );
    const completed = await fetch(
      `${server.url}/api/account/central/complete`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${client.session.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ state: grant.state, code: grant.code }),
      },
    ).then((response) => response.json());
    assert.equal(completed.linked, true);
    const profile = await client.wait(
      (message) =>
        message.type === "account:profile" &&
        message.profile?.central?.subject === "central-window-local",
    );
    assert.equal(profile.profile.userName, "window-local");
  });

  it("returns the token for a new account through the official window", async () => {
    const client = await localClient();
    const started = await fetch(`${server.url}/api/account/central/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "login", lang: "pt" }),
    }).then((response) => response.json());
    const grant = prepareWindow(
      started,
      "central-window-login",
      "central-window-login",
      "Central Window Login",
    );
    const completed = await fetch(
      `${server.url}/api/account/central/complete`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state: grant.state, code: grant.code }),
      },
    ).then((response) => response.json());
    assert.equal(completed.linked, false);
    assert.ok(completed.token);
    assert.equal(completed.suggestedHandle, "central-window-login");

    client.speak({
      type: "login:central",
      token: completed.token,
      handle: "window-central-login",
    });
    const auth = await client.wait(
      (message) =>
        message.type === "authenticated" &&
        message.profile?.central?.subject === "central-window-login",
    );
    assert.equal(auth.profile.userName, "window-central-login");
  });
});
