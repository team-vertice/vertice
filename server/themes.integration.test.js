import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { after, before, describe, it } from "node:test";

delete process.env.DATABASE_URL;
delete process.env.VERTICE_CHAT_S3_ENDPOINT;
delete process.env.VERTICE_ADMIN_PORT;
delete process.env.GOOGLE_CLIENT_ID;
delete process.env.VERTICE_CONVIDADOS;
delete process.env.VERTICE_DONO;
const folder = mkdtempSync(join(tmpdir(), "vertice-temas-http-"));
process.env.VERTICE_CHAT_DADOS = folder;
process.env.VERTICE_AUTH = "local";
const { startVerticeServer } = await import("./server.js");

let server;
let base;

before(async () => {
  server = await startVerticeServer({ port: 0, chat: { dataDir: folder } });
  base = `http://127.0.0.1:${server.port}`;
});

after(async () => {
  server.server.closeAllConnections?.();
  await server.close();
  delete process.env.VERTICE_AUTH;
  rmSync(folder, { recursive: true, force: true });
});

describe("public theme routes", () => {
  it("serves active event themes with CORS", async () => {
    await server.themes.createTheme({
      name: "Winter",
      forced: true,
      theme: { background: { kind: "solid", color: "#001122" }, overlay: 30 },
    });
    const response = await fetch(`${base}/api/themes`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
    const body = await response.json();
    assert.equal(body.themes[0].name, "Winter");
    assert.equal(body.themes[0].forced, true);
    assert.equal(body.forced, body.themes[0].id);
  });

  it("publishes local-host themes with their assets for VPN clients", async () => {
    const theme = await server.themes.createTheme({
      name: "Sala local",
      local: true,
      theme: { background: { kind: "solid", color: "#102030" }, overlay: 10 },
    });
    const asset = await server.themes.saveThemeAsset(theme.id, {
      kind: "background",
      stream: Readable.from(Buffer.from("local-bytes")),
      mime: "image/webp",
      declaredSize: 11,
    });
    const response = await fetch(`${base}/api/themes`);
    assert.equal(response.status, 200);
    const body = await response.json();
    const found = body.themes.find((item) => item.id === theme.id);
    assert.equal(found.origin, "local-host");
    assert.equal(found.background.url, asset.url);
    const image = await fetch(`${base}${found.background.url}`);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get("content-type"), "image/webp");
    assert.equal(Buffer.from(await image.arrayBuffer()).toString(), "local-bytes");
  });

  it("serves advanced CSS assets for VPN clients", async () => {
    const theme = await server.themes.createTheme({
      name: "Sala avançada",
      local: true,
      theme: {
        background: { kind: "solid", color: "#102030" },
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
      },
    });
    const saved = await server.themes.saveThemeAsset(theme.id, {
      kind: "advanced",
      slot: "0",
      stream: Readable.from(Buffer.from("adv-bytes")),
      mime: "image/png",
      declaredSize: 9,
    });
    const body = await (await fetch(`${base}/api/themes`)).json();
    const found = body.themes.find((item) => item.id === theme.id);
    assert.equal(found.advanced.assets[0].url, saved.url);
    assert.equal(found.advanced.assets[0].mime, "image/png");
    assert.equal(found.advanced.assets[0].size, 9);
    const image = await fetch(`${base}${found.advanced.assets[0].url}`);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get("content-type"), "image/png");
    assert.equal(Buffer.from(await image.arrayBuffer()).toString(), "adv-bytes");

    const copy = await server.themes.duplicateTheme(theme.id, { name: "Cópia" });
    const copyBody = await (await fetch(`${base}/api/themes`)).json();
    const publishedCopy = copyBody.themes.find((item) => item.id === copy.id);
    assert.notEqual(
      publishedCopy.advanced.assets[0].url,
      found.advanced.assets[0].url,
    );
    const copiedImage = await fetch(`${base}${publishedCopy.advanced.assets[0].url}`);
    assert.equal(Buffer.from(await copiedImage.arrayBuffer()).toString(), "adv-bytes");
  });

  it("serves uploaded assets and rejects an unauthenticated account list", async () => {
    const theme = await server.themes.createTheme({ name: "Photo" });
    const asset = await server.themes.saveThemeAsset(theme.id, {
      kind: "background",
      stream: Readable.from(Buffer.from("image-bytes")),
      mime: "image/webp",
      declaredSize: 11,
    });
    const image = await fetch(`${base}${asset.url}`);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get("content-type"), "image/webp");
    assert.equal(Buffer.from(await image.arrayBuffer()).toString(), "image-bytes");

    const account = await fetch(`${base}/api/themes/account`);
    assert.equal(account.status, 401);
  });
});
