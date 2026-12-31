// The local/deploy server proxies the official provider catalog and lets a
// room start an official-provider app through the cached manifest.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { WebSocket } from "ws";

delete process.env.DATABASE_URL;
delete process.env.VERTICE_CHAT_S3_ENDPOINT;
delete process.env.VERTICE_ADMIN_PORT;
delete process.env.VERTICE_DEVELOPER_PORT;
delete process.env.VERTICE_AUTH;
delete process.env.VERTICE_DONO;
delete process.env.VERTICE_JWT_SEGREDO;

const provider = http.createServer((request, response) => {
  if (request.url === "/api/apps/official") {
    response.writeHead(200, {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    });
    response.end(
      JSON.stringify({
        version: 1,
        revision: 5,
        server: [
          {
            id: "official-server-app",
            name: "App Oficial",
            description: "Do servidor oficial",
            version: "1.0.0",
            entry: "/community-apps/official-server-app/token/index.html",
            icon: "✨",
            maxPlayers: 4,
            scope: "server",
          },
        ],
        community: [
          {
            id: "official-community-app",
            name: "App Comunidade Oficial",
            description: "Da comunidade oficial",
            version: "2.0.0",
            entry: "/community-apps/official-community-app/token/index.html",
            icon: "🌎",
            maxPlayers: 6,
            scope: "community",
          },
        ],
      }),
    );
    return;
  }
  response.writeHead(404).end();
});
await new Promise((resolve) => provider.listen(0, "127.0.0.1", resolve));
const providerUrl = `http://127.0.0.1:${provider.address().port}`;

const folder = mkdtempSync(join(tmpdir(), "vertice-official-apps-"));
const clientDir = join(folder, "client");
mkdirSync(clientDir, { recursive: true });
writeFileSync(join(clientDir, "index.html"), "<!doctype html><title>ok</title>");
process.env.VERTICE_CHAT_DADOS = join(folder, "data");
process.env.VERTICE_CLIENT_DIR = clientDir;
process.env.VERTICE_OFFICIAL_PROVIDER_URL = providerUrl;

const { startVerticeServer } = await import("./server.js");

let server;
const clients = [];
before(async () => {
  server = await startVerticeServer({
    port: 0,
    chat: { dataDir: join(folder, "data") },
  });
});
after(async () => {
  for (const ws of clients) ws.terminate();
  await server.close();
  await new Promise((resolve) => provider.close(resolve));
  delete process.env.VERTICE_CHAT_DADOS;
  delete process.env.VERTICE_CLIENT_DIR;
  delete process.env.VERTICE_OFFICIAL_PROVIDER_URL;
  rmSync(folder, { recursive: true, force: true });
});

async function wsClient() {
  const ws = new WebSocket(`ws://localhost:${server.port}`);
  const received = [];
  ws.on("message", (raw) => received.push(JSON.parse(String(raw))));
  clients.push(ws);
  await new Promise((resolve) => ws.once("open", resolve));
  const speak = (message) => ws.send(JSON.stringify(message));
  const wait = async (predicate, timeout = 5000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const found = received.find(predicate);
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("message did not arrive");
  };
  speak({ type: "client", protocol: 2, version: "2.17.1" });
  await wait((message) => message.type === "auth-config");
  return { speak, wait, received };
}

describe("official app catalog proxy", () => {
  it("proxies the official provider with absolute URLs", async () => {
    const response = await fetch(`http://localhost:${server.port}/api/apps/official`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.revision, 5);
    assert.equal(body.server[0].id, "official-server-app");
    assert.equal(
      body.server[0].entry,
      `${providerUrl}/community-apps/official-server-app/token/index.html`,
    );
    assert.equal(body.community[0].scope, "community");
  });

  it("lets a room start an official app using the proxied catalog", async () => {
    const c = await wsClient();
    c.speak({ type: "guest", guestName: "Oficial" });
    await c.wait((message) => message.type === "authenticated");
    c.speak({ type: "join-room", code: "PATIO" });
    await c.wait(
      (message) => message.type === "room-joined" && message.room?.code === "PATIO",
    );
    c.speak({ type: "app:start", appId: "official-community-app" });
    const joined = await c.wait(
      (message) =>
        message.type === "app:joined" &&
        message.session?.appId === "official-community-app",
    );
    assert.equal(joined.session.appId, "official-community-app");
    c.speak({ type: "app:end", sessionId: joined.session.id });
    await c.wait(
      (message) => message.type === "app:sessions" && message.sessions.length === 0,
    );
  });
});
