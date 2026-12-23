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
const folder = mkdtempSync(join(tmpdir(), "vertice-account-themes-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "servidor";
process.env.VERTICE_JWT_SEGREDO = "segredo-de-teste-com-mais-de-32-caracteres";
const { startVerticeServer } = await import("./server.js");

let server;
let base;
let token;
const sockets = [];

before(async () => {
  server = await startVerticeServer({ port: 0, chat: { dataDir: folder } });
  base = `http://127.0.0.1:${server.port}`;
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}`);
  sockets.push(ws);
  const messages = [];
  ws.on("message", (raw) => messages.push(JSON.parse(String(raw))));
  await new Promise((resolve) => ws.once("open", resolve));
  ws.send(JSON.stringify({ type: "client", protocol: 2, version: "2.10.1" }));
  ws.send(
    JSON.stringify({
      type: "register",
      username: "themeuser",
      password: "senha-boa-123",
    }),
  );
  const waitFor = async (test) => {
    for (let index = 0; index < 200; index += 1) {
      const found = messages.find(test);
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("message did not arrive");
  };
  const auth = await waitFor((message) => message.type === "auth");
  token = auth.access;
});

after(async () => {
  for (const socket of sockets) socket.terminate();
  server.server.closeAllConnections?.();
  await server.close();
  delete process.env.VERTICE_AUTH;
  delete process.env.VERTICE_JWT_SEGREDO;
  rmSync(folder, { recursive: true, force: true });
});

const authHeaders = () => ({ Authorization: `Bearer ${token}` });

describe("account theme routes", () => {
  it("creates, uploads, lists and deletes a private theme", async () => {
    const created = await fetch(`${base}/api/themes/account`, {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Mine",
        background: { kind: "solid", color: "#123456" },
        overlay: 20,
      }),
    });
    assert.equal(created.status, 201);
    const theme = (await created.json()).theme;

    const uploaded = await fetch(
      `${base}/api/themes/account/${theme.id}/asset?kind=background`,
      {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "image/webp" },
        body: Buffer.from("image-data"),
      },
    );
    assert.equal(uploaded.status, 201);

    const list = await fetch(`${base}/api/themes/account`, {
      headers: authHeaders(),
    });
    const body = await list.json();
    const saved = body.themes.find((item) => item.id === theme.id);
    assert.equal(saved.name, "Mine");
    assert.equal(saved.background.kind, "media");
    assert.match(saved.background.url, /\/api\/themes\/account\/.+\/asset\/.+/);

    const asset = await fetch(`${base}${saved.background.url}`, {
      headers: authHeaders(),
    });
    assert.equal(asset.status, 200);
    assert.equal(Buffer.from(await asset.arrayBuffer()).toString(), "image-data");

    const removed = await fetch(
      `${base}/api/themes/account/${theme.id}`,
      { method: "DELETE", headers: authHeaders() },
    );
    assert.equal(removed.status, 200);
  });

  it("preserves advanced theme settings", async () => {
    const advanced = {
      css: ".sidebar { border-radius: 12px; }",
      motion: "glide",
      profile: "retro95",
      colorway: "graphite",
    };
    const created = await fetch(`${base}/api/themes/account`, {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Advanced account",
        background: { kind: "solid", color: "#123456" },
        advanced,
      }),
    });
    assert.equal(created.status, 201);
    const theme = (await created.json()).theme;
    assert.deepEqual(theme.advanced, advanced);

    const updated = await fetch(`${base}/api/themes/account/${theme.id}`, {
      method: "PATCH",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ advanced: null }),
    });
    assert.equal(updated.status, 200);
    assert.equal((await updated.json()).theme.advanced, undefined);

    const list = await fetch(`${base}/api/themes/account`, {
      headers: authHeaders(),
    });
    const body = await list.json();
    const saved = body.themes.find((item) => item.id === theme.id);
    assert.equal(saved.advanced, undefined);
  });

  it("uploads and serves advanced CSS assets", async () => {
    const created = await fetch(`${base}/api/themes/account`, {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Advanced files",
        background: { kind: "solid", color: "#123456" },
        advanced: {
          css: ".sidebar { background-image: url([0]); }",
          motion: "fade",
          assets: [
            {
              id: "local-inline",
              name: "texture.png",
              mime: "image/png",
              size: 9,
            },
          ],
        },
      }),
    });
    assert.equal(created.status, 201);
    const theme = (await created.json()).theme;
    const uploaded = await fetch(
      `${base}/api/themes/account/${theme.id}/asset?kind=advanced&slot=0`,
      {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "image/png" },
        body: Buffer.from("adv-bytes"),
      },
    );
    assert.equal(uploaded.status, 201);
    const asset = (await uploaded.json()).asset;
    assert.equal(asset.mime, "image/png");
    assert.equal(asset.size, 9);

    const list = await fetch(`${base}/api/themes/account`, {
      headers: authHeaders(),
    });
    const saved = (await list.json()).themes.find(
      (item) => item.id === theme.id,
    );
    assert.equal(saved.advanced.assets[0].url, asset.url);
    assert.equal(saved.advanced.assets[0].mime, "image/png");
    assert.equal(saved.advanced.assets[0].size, 9);
    const file = await fetch(`${base}${saved.advanced.assets[0].url}`, {
      headers: authHeaders(),
    });
    assert.equal(file.status, 200);
    assert.equal(Buffer.from(await file.arrayBuffer()).toString(), "adv-bytes");
  });

  it("requires a real account", async () => {
    const response = await fetch(`${base}/api/themes/account`);
    assert.equal(response.status, 401);
  });
});
