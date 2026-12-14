import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { createHomeStore } from "./home/store.js";
import { createHomeRoutes } from "./home/http.js";

const adminToken = "admin-token";
const editorToken = "editor-token";
const memberToken = "member-token";
let folder;
let server;
let base;
let changes = 0;

before(async () => {
  folder = mkdtempSync(join(tmpdir(), "vertice-home-http-"));
  const home = createHomeStore({ folder });
  const profiles = {
    // The Owner always edits, even without a single stored permission.
    [adminToken]: { id: "owner", dono: true },
    [editorToken]: {
      id: "editor",
      dono: false,
      permissoes: ["gerenciar_tela_inicial"],
    },
    [memberToken]: { id: "member", dono: false, permissoes: [] },
  };
  const accounts = {
    // Simulates a session created before an ownership change: the socket
    // profile is stale, but the fresh profile still says Owner.
    socketByAccess: async (token) =>
      profiles[token]
        ? {
            conta:
              token === adminToken
                ? { ...profiles[token], dono: false }
                : profiles[token],
          }
        : null,
    profileByAccess: async (token) => profiles[token] ?? null,
  };
  const handle = createHomeRoutes({
    home,
    accounts,
    onChange: () => changes++,
  });
  server = http.createServer((request, response) => {
    const url = new URL(request.url, "http://local");
    handle(request, response, url)
      .then((handled) => {
        if (!handled) response.writeHead(404).end();
      })
      .catch((error) => {
        response.writeHead(500).end(String(error));
      });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  rmSync(folder, { recursive: true, force: true });
});

function request(path, init = {}) {
  return fetch(base + path, init);
}

describe("home screen HTTP editor", () => {
  it("reads publicly and rejects anonymous or member writes", async () => {
    const publicRead = await request("/api/home");
    assert.equal(publicRead.status, 200);

    const anonymous = await request("/api/home", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ hero: { title: "Anônimo" } }),
    });
    assert.equal(anonymous.status, 401);

    const member = await request("/api/home", {
      method: "PUT",
      headers: {
        authorization: `Bearer ${memberToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ hero: { title: "Membro" } }),
    });
    assert.equal(member.status, 403);
  });

  it("lets the Owner save, upload and serve media without extra permissions", async () => {
    const saved = await request("/api/home", {
      method: "PUT",
      headers: {
        authorization: `Bearer ${adminToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        revision: 0,
        hero: { title: "Direto na tela" },
        topics: [{ icon: "◌", title: "Primeiro" }],
      }),
    });
    assert.equal(saved.status, 200);
    const content = await saved.json();
    assert.equal(content.hero.title, "Direto na tela");
    assert.equal(changes, 1);

    const upload = await request("/api/home/asset", {
      method: "POST",
      headers: {
        authorization: `Bearer ${adminToken}`,
        "content-type": "image/png",
      },
      body: Buffer.from("imagem"),
    });
    assert.equal(upload.status, 201);
    const { asset } = await upload.json();
    assert.equal(asset.kind, "image");

    const media = await request(`/home/assets/${asset.id}`);
    assert.equal(media.status, 200);
    assert.equal(await media.text(), "imagem");

    const gif = await request("/api/home/asset?name=animacao.gif", {
      method: "POST",
      headers: {
        authorization: `Bearer ${adminToken}`,
        "content-type": "application/octet-stream",
      },
      body: Buffer.from("gif"),
    });
    assert.equal(gif.status, 201);
    assert.equal((await gif.json()).asset.mime, "image/gif");

    const stale = await request("/api/home", {
      method: "PUT",
      headers: {
        authorization: `Bearer ${adminToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        revision: 0,
        hero: { title: "Versão antiga" },
      }),
    });
    assert.equal(stale.status, 409);
  });

  it("allows the host machine to edit in local mode and denies remote hosts", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vertice-home-local-"));
    const home = createHomeStore({ folder: dir });
    let allow = true;
    const handle = createHomeRoutes({
      home,
      allowLocal: () => allow,
    });
    const local = http.createServer((request, response) => {
      const url = new URL(request.url, "http://local");
      handle(request, response, url)
        .then((handled) => {
          if (!handled) response.writeHead(404).end();
        })
        .catch((error) => response.writeHead(500).end(String(error)));
    });
    await new Promise((resolve) => local.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${local.address().port}`;
    try {
      const saved = await fetch(`${origin}/api/home`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ hero: { title: "Dono local" } }),
      });
      assert.equal(saved.status, 200);
      assert.equal((await saved.json()).hero.title, "Dono local");

      allow = false;
      const denied = await fetch(`${origin}/api/home`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ hero: { title: "Remoto" } }),
      });
      assert.equal(denied.status, 403);
      assert.equal((await denied.json()).codigo, "modo-local");
    } finally {
      await new Promise((resolve) => local.close(resolve));
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("accepts the dedicated home-screen permission", async () => {
    const current = await (await request("/api/home")).json();
    const saved = await request("/api/home", {
      method: "PUT",
      headers: {
        authorization: `Bearer ${editorToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        revision: current.revision,
        hero: { title: "Editor da home" },
      }),
    });
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).hero.title, "Editor da home");
  });
});
