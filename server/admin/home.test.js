import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { createAdmin } from "./admin.js";
import { createHomeStore } from "../home/store.js";
import { createLog } from "./log.js";

const folders = [];
const panels = [];
after(async () => {
  for (const panel of panels) await panel.close();
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

async function start() {
  const folder = mkdtempSync(join(tmpdir(), "admin-home-"));
  folders.push(folder);
  const home = createHomeStore({ folder });
  let changes = 0;
  const admin = createAdmin({
    log: createLog(),
    password: "segredo",
    home,
    onHomeChange: () => changes++,
  });
  const { porta } = await admin.open({ porta: 0, host: "127.0.0.1" });
  panels.push(admin);
  const base = `http://127.0.0.1:${porta}`;
  const basic = "Basic " + Buffer.from("admin:segredo").toString("base64");
  const request = (path, init = {}) =>
    fetch(base + path, {
      ...init,
      headers: { authorization: basic, ...init.headers },
    });
  return { request, changes: () => changes };
}

const brand = { "x-vertice-admin": "1" };

describe("admin home screen", () => {
  it("saves the hero and topics and notifies clients", async () => {
    const { request, changes } = await start();

    const initial = await (await request("/api/home")).json();
    assert.equal(initial.version, 1);
    assert.deepEqual(initial.topics, []);

    const saved = await request("/api/home", {
      method: "PUT",
      headers: { "content-type": "application/json", ...brand },
      body: JSON.stringify({
        revision: initial.revision,
        hero: { eyebrow: "sala", title: "Bem-vindo", description: "Olá" },
        topics: [{ icon: "◌", title: "Sala 1", description: "Entre" }],
      }),
    });
    assert.equal(saved.status, 200);
    const content = await saved.json();
    assert.equal(content.hero.title, "Bem-vindo");
    assert.equal(content.topics[0].title, "Sala 1");
    assert.equal(changes(), 1);

    const stale = await request("/api/home", {
      method: "PUT",
      headers: { "content-type": "application/json", ...brand },
      body: JSON.stringify({ revision: initial.revision, hero: { title: "Antigo" } }),
    });
    assert.equal(stale.status, 409);
  });

  it("uploads media, serves it with range and rejects unknown references", async () => {
    const { request } = await start();

    const upload = await request("/api/home/asset", {
      method: "POST",
      headers: { "content-type": "image/png", ...brand },
      body: Buffer.from("imagem"),
    });
    assert.equal(upload.status, 201);
    const { asset } = await upload.json();
    assert.equal(asset.kind, "image");

    const full = await request(`/api/home/assets/${asset.id}`);
    assert.equal(full.status, 200);
    assert.equal(await full.text(), "imagem");

    const partial = await request(`/api/home/assets/${asset.id}`, {
      headers: { range: "bytes=0-2" },
    });
    assert.equal(partial.status, 206);
    assert.equal(await partial.text(), "ima");

    const gif = await request("/api/home/asset?name=animacao.gif", {
      method: "POST",
      headers: { "content-type": "application/octet-stream", ...brand },
      body: Buffer.from("gif"),
    });
    assert.equal(gif.status, 201);
    assert.equal((await gif.json()).asset.mime, "image/gif");

    const invalid = await request("/api/home", {
      method: "PUT",
      headers: { "content-type": "application/json", ...brand },
      body: JSON.stringify({
        hero: {
          title: "Sem arquivo",
          media: {
            id: "00000000-0000-4000-8000-000000000000",
            kind: "image",
            mime: "image/png",
          },
        },
      }),
    });
    assert.equal(invalid.status, 400);
  });

  it("requires the admin header for changes", async () => {
    const { request } = await start();
    const response = await request("/api/home/asset", {
      method: "POST",
      headers: { "content-type": "image/png" },
      body: Buffer.from("x"),
    });
    assert.equal(response.status, 403);
  });
});
