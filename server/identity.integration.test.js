// End-to-end: the Server tab edits the name/image, the public endpoint exposes
// them to the desktop rail, and the icon comes from the same avatar storage.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

delete process.env.DATABASE_URL;
delete process.env.VERTICE_CHAT_S3_ENDPOINT;
const folder = mkdtempSync(join(tmpdir(), "vertice-identity-integration-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_ADMIN_PORT = "0";
process.env.VERTICE_ADMIN_SENHA = "segredo-admin";
const { startVerticeServer } = await import("./server.js");

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl9sAAAAASUVORK5CYII=",
  "base64",
);
const adminHeaders = {
  authorization:
    "Basic " + Buffer.from("admin:segredo-admin").toString("base64"),
};
const brand = { "x-vertice-admin": "1" };

let server;
let main;
let panel;

async function admin(path, init = {}) {
  return fetch(panel + path, {
    ...init,
    headers: { ...adminHeaders, ...init.headers },
  });
}

before(async () => {
  server = await startVerticeServer({
    port: 0,
    chat: { dataDir: folder },
    auth: "local",
  });
  assert.ok(server.painel, "admin panel should be open");
  main = `http://127.0.0.1:${server.port}`;
  panel = `http://127.0.0.1:${server.painel.port}`;
});

after(async () => {
  await server.close();
  rmSync(folder, { recursive: true, force: true });
  delete process.env.VERTICE_CHAT_DADOS;
  delete process.env.VERTICE_ADMIN_PORT;
  delete process.env.VERTICE_ADMIN_SENHA;
});

describe("server identity in the admin panel", () => {
  it("starts empty and exposes the public endpoint with CORS", async () => {
    const panelInfo = await (await admin("/api/server")).json();
    assert.deepEqual(panelInfo.identidade, { name: "", icon: null });

    const response = await fetch(`${main}/server-info`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
    assert.deepEqual(await response.json(), { name: "", icon: null });
  });

  it("saves the name and requires the admin header for changes", async () => {
    const blocked = await admin("/api/server/identity", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Sem cabeçalho" }),
    });
    assert.equal(blocked.status, 403);

    const saved = await admin("/api/server/identity", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...brand },
      body: JSON.stringify({ name: "  Comunidade do César  " }),
    });
    assert.equal(saved.status, 200);
    assert.deepEqual(await saved.json(), {
      name: "Comunidade do César",
      icon: null,
    });

    const publicInfo = await (await fetch(`${main}/server-info`)).json();
    assert.equal(publicInfo.name, "Comunidade do César");
  });

  it("uploads an icon, serves it publicly and replaces the old file", async () => {
    const uploaded = await admin("/api/server/identity/icon", {
      method: "POST",
      headers: { "Content-Type": "image/png", ...brand },
      body: PNG,
    });
    assert.equal(uploaded.status, 201);
    const first = await uploaded.json();
    assert.match(first.icon, /^\/avatar\/[0-9a-f-]{36}\.png$/);

    const image = await fetch(main + first.icon);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get("content-type"), "image/png");
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), PNG);

    const publicInfo = await (await fetch(`${main}/server-info`)).json();
    assert.equal(publicInfo.icon, first.icon);

    const second = await (
      await admin("/api/server/identity/icon", {
        method: "POST",
        headers: { "Content-Type": "image/webp", ...brand },
        body: PNG,
      })
    ).json();
    assert.notEqual(second.icon, first.icon);
    assert.equal((await fetch(main + first.icon)).status, 404);
    assert.equal((await fetch(main + second.icon)).status, 200);
  });

  it("rejects unsupported image types and removes the icon", async () => {
    const rejected = await admin("/api/server/identity/icon", {
      method: "POST",
      headers: { "Content-Type": "image/svg+xml", ...brand },
      body: "<svg/>",
    });
    assert.equal(rejected.status, 400);
    assert.equal((await rejected.json()).codigo, "formato");

    const before = await (await admin("/api/server/identity")).json();
    const removed = await admin("/api/server/identity/icon", {
      method: "DELETE",
      headers: brand,
    });
    assert.equal(removed.status, 200);
    assert.deepEqual(await removed.json(), {
      name: "Comunidade do César",
      icon: null,
    });
    assert.equal((await fetch(main + before.icon)).status, 404);
    assert.deepEqual(
      await (await fetch(`${main}/server-info`)).json(),
      { name: "Comunidade do César", icon: null },
    );
  });
});
