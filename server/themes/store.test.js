import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { after, before, describe, it } from "node:test";
import { createThemeStore } from "./store.js";

let folder;
let store;

before(() => {
  folder = mkdtempSync(join(tmpdir(), "vertice-themes-"));
  store = createThemeStore({ folder });
});

after(() => {
  rmSync(folder, { recursive: true, force: true });
});

const stream = (text) => Readable.from(Buffer.from(text));

describe("server theme store", () => {
  it("publishes active themes and hides scheduled or disabled ones", async () => {
    const active = await store.createTheme({
      name: "Winter",
      forced: true,
      theme: {
        background: { kind: "solid", color: "#001122" },
        palette: { accent: "#ff0000", canvas: "#220000" },
      },
    });
    await store.createTheme({
      name: "Future",
      startsAt: Date.now() + 60_000,
      theme: { background: { kind: "solid", color: "#112233" } },
    });
    const disabled = await store.createTheme({
      name: "Disabled",
      theme: { background: { kind: "solid", color: "#223344" } },
    });
    await store.updateTheme(disabled.id, { disabled: true });

    const publicList = await store.publicList();
    assert.deepEqual(
      publicList.themes.map((theme) => theme.name),
      ["Winter"],
    );
    assert.equal(publicList.forced, active.id);
    assert.equal(publicList.themes[0].origin, "server-event");
    assert.equal(publicList.themes[0].palette.accent, "#ff0000");
    assert.ok(Number(publicList.themes[0].revision) > 0);
  });

  it("changes the public revision when the admin edits the theme", async () => {
    const theme = await store.createTheme({
      name: "Revision",
      theme: {
        background: { kind: "solid", color: "#001122" },
        palette: { accent: "#111111" },
      },
    });
    const first = (await store.publicList()).themes.find(
      (item) => item.id === theme.id,
    );
    await new Promise((resolve) => setTimeout(resolve, 5));
    await store.updateTheme(theme.id, {
      theme: {
        background: { kind: "solid", color: "#001122" },
        palette: { accent: "#222222" },
      },
    });
    const second = (await store.publicList()).themes.find(
      (item) => item.id === theme.id,
    );
    assert.ok(second.revision > first.revision);
  });

  it("stores, publishes and clears advanced theme settings", async () => {
    const css =
      ".sidebar { border-radius: 12px; }\n" +
      "@keyframes vt-theme-pop { from { opacity: 0; } }\n" +
      ".room-glyph { background-image: url(\"data:image/png;base64,AAAA\"); color: rgb(255 0 0 / 50%); }";
    const advanced = {
      css,
      motion: "lift",
      profile: "aero7",
      colorway: "pink",
    };
    const theme = await store.createTheme({
      name: "Advanced",
      theme: {
        background: { kind: "solid", color: "#001122" },
        advanced,
      },
    });
    assert.deepEqual(theme.theme.advanced, advanced);
    let published = (await store.publicList()).themes.find(
      (item) => item.id === theme.id,
    );
    assert.deepEqual(published.advanced, advanced);

    await assert.rejects(
      store.updateTheme(theme.id, {
        theme: {
          background: { kind: "solid", color: "#001122" },
          advanced: { css: ".x { color: red !important; }", motion: "fade" },
        },
      }),
      /Invalid advanced theme/,
    );
    await assert.rejects(
      store.updateTheme(theme.id, {
        theme: {
          background: { kind: "solid", color: "#001122" },
          advanced: {
            css: ".x { background: url(https://example.com/x.png); }",
            motion: "fade",
          },
        },
      }),
      /Invalid advanced theme/,
    );
    await assert.rejects(
      store.updateTheme(theme.id, {
        theme: {
          background: { kind: "solid", color: "#001122" },
          advanced: { css: ".x { color: red;", motion: "fade" },
        },
      }),
      /Invalid advanced theme/,
    );
    await assert.rejects(
      store.updateTheme(theme.id, {
        theme: {
          background: { kind: "solid", color: "#001122" },
          advanced: {
            css: ".x {\n  color: red\n  background: blue;\n}",
            motion: "fade",
          },
        },
      }),
      /Invalid advanced theme/,
    );

    await store.updateTheme(theme.id, {
      theme: {
        background: { kind: "solid", color: "#001122" },
        advanced: {
          css: "",
          motion: "fade",
          profile: "unknown",
          colorway: "pink",
        },
      },
    });
    published = (await store.publicList()).themes.find(
      (item) => item.id === theme.id,
    );
    assert.deepEqual(published.advanced, { css: "", motion: "fade" });

    await store.updateTheme(theme.id, {
      theme: { background: { kind: "solid", color: "#001122" } },
    });
    published = (await store.publicList()).themes.find(
      (item) => item.id === theme.id,
    );
    assert.equal(published.advanced, undefined);
  });

  it("stores validated advanced asset indexes", async () => {
    const asset = {
      id: "4b8730f6-368c-4ca8-92ae-42c88e27144b",
      name: "texture.png",
      mime: "image/png",
      size: 1234,
    };
    const theme = await store.createTheme({
      name: "With asset",
      theme: {
        background: { kind: "solid", color: "#001122" },
        advanced: {
          css: ".sidebar { background-image: url([0]); }",
          motion: "fade",
          assets: [asset],
        },
      },
    });
    const published = (await store.publicList()).themes.find(
      (item) => item.id === theme.id,
    );
    assert.deepEqual(published.advanced.assets, [asset]);
    await assert.rejects(
      store.createTheme({
        name: "Missing asset",
        theme: {
          background: { kind: "solid", color: "#001122" },
          advanced: {
            css: ".sidebar { background-image: url([0]); }",
            motion: "fade",
          },
        },
      }),
      /Invalid advanced theme/,
    );
  });

  it("remaps and removes stored advanced assets when the list changes", async () => {
    const theme = await store.createTheme({
      name: "Advanced assets",
      theme: {
        background: { kind: "solid", color: "#112233" },
        advanced: {
          css: ".a { background-image: url([0]); } .b { background-image: url([1]); }",
          motion: "fade",
          assets: [
            { id: "placeholder-a", name: "a.png", mime: "image/png" },
            { id: "placeholder-b", name: "b.png", mime: "image/png" },
          ],
        },
      },
    });
    const first = await store.saveThemeAsset(theme.id, {
      kind: "advanced",
      slot: 0,
      stream: stream("A"),
      mime: "image/png",
      declaredSize: 1,
    });
    const second = await store.saveThemeAsset(theme.id, {
      kind: "advanced",
      slot: 1,
      stream: stream("B"),
      mime: "image/png",
      declaredSize: 1,
    });
    await store.updateTheme(theme.id, {
      theme: {
        background: { kind: "solid", color: "#112233" },
        advanced: {
          css: ".b { background-image: url([0]); }",
          motion: "fade",
          assets: [{ id: second.id, name: "b.png", mime: "image/png" }],
        },
      },
    });
    const published = (await store.publicList()).themes.find(
      (item) => item.id === theme.id,
    );
    assert.equal(published.advanced.assets.length, 1);
    assert.equal(published.advanced.assets[0].url, second.url);
    assert.equal(await store.openAsset(theme.id, first.id), null);
    const opened = await store.openAsset(theme.id, second.id);
    const chunks = [];
    for await (const chunk of opened.stream) chunks.push(chunk);
    assert.equal(Buffer.concat(chunks).toString(), "B");
  });

  it("keeps advanced settings when duplicating a theme", async () => {
    const theme = await store.createTheme({
      name: "Advanced copy",
      theme: {
        background: { kind: "solid", color: "#001122" },
        advanced: { css: ".sidebar { color: red; }", motion: "glint" },
      },
    });
    const copy = await store.duplicateTheme(theme.id, { name: "Copy" });
    assert.deepEqual(copy.theme.advanced, {
      css: ".sidebar { color: red; }",
      motion: "glint",
    });
  });

  it("stores a background and exposes an immutable asset URL", async () => {
    const theme = await store.createTheme({ name: "Photo" });
    const saved = await store.saveThemeAsset(theme.id, {
      kind: "background",
      stream: stream("png-data"),
      mime: "image/png",
      declaredSize: 8,
    });
    assert.match(saved.url, /^\/themes\/.+\/.+$/);

    const publicList = await store.publicList();
    const published = publicList.themes.find((item) => item.id === theme.id);
    assert.equal(published.background.kind, "media");
    assert.equal(published.background.mime, "image/png");
    assert.equal(published.background.url, saved.url);

    const opened = await store.openAsset(theme.id, saved.id);
    assert.equal(opened.mime, "image/png");
    const chunks = [];
    for await (const chunk of opened.stream) chunks.push(chunk);
    assert.equal(Buffer.concat(chunks).toString(), "png-data");
  });

  it("duplicates a theme, its window and its assets", async () => {
    const source = await store.createTheme({
      name: "Original",
      startsAt: Date.now() + 60_000,
      endsAt: Date.now() + 120_000,
      forced: true,
      theme: {
        background: { kind: "solid", color: "#001122" },
        palette: { accent: "#ff0000" },
      },
    });
    const saved = await store.saveThemeAsset(source.id, {
      kind: "background",
      stream: stream("copy-data"),
      mime: "image/png",
      declaredSize: 9,
    });
    const copy = await store.duplicateTheme(source.id, { name: "Copy" });
    assert.notEqual(copy.id, source.id);
    assert.equal(copy.name, "Copy");
    assert.equal(copy.forced, false);
    assert.equal(copy.disabled, false);
    assert.equal(copy.startsAt, source.startsAt);
    assert.equal(copy.endsAt, source.endsAt);
    assert.equal(copy.theme.palette.accent, "#ff0000");
    const copied = copy.assets.background;
    assert.notEqual(copied.id, saved.id);
    const opened = await store.openAsset(copy.id, copied.id);
    const chunks = [];
    for await (const chunk of opened.stream) chunks.push(chunk);
    assert.equal(Buffer.concat(chunks).toString(), "copy-data");
  });

  it("rejects unsupported image types", async () => {
    const theme = await store.createTheme({ name: "Bad" });
    await assert.rejects(
      store.saveThemeAsset(theme.id, {
        kind: "background",
        stream: stream("x"),
        mime: "image/svg+xml",
      }),
      /Unsupported image type/,
    );
  });

  it("creates a sound pack with per-slot assets", async () => {
    const pack = await store.createPack({ name: "Arcade" });
    const saved = await store.savePackAsset(pack.id, {
      slot: "join",
      stream: stream("mp3"),
      mime: "audio/mpeg",
      declaredSize: 3,
    });
    const publicList = await store.publicList();
    const published = publicList.packs.find((item) => item.id === pack.id);
    assert.equal(published.name, "Arcade");
    assert.equal(published.slots.join.kind, "url");
    assert.equal(published.slots.join.url, saved.url);
  });

  it("removes a theme and its files", async () => {
    const theme = await store.createTheme({ name: "Temporary" });
    const saved = await store.saveThemeAsset(theme.id, {
      kind: "background",
      stream: stream("x"),
      mime: "image/webp",
    });
    assert.equal(await store.deleteTheme(theme.id), true);
    assert.equal(await store.openAsset(theme.id, saved.id), null);
  });
});
