import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  assetUrl,
  createThemeLibrary,
  THEME_LIBRARY_MIGRATION_VERSION,
} from "./theme-library.js";

const theme = (id, assetId) => ({
  id,
  name: `Theme ${id}`,
  origin: "device",
  background: { kind: "media", assetId, mime: "image/png" },
  overlay: 0,
  blur: 0,
  fit: "cover",
  position: "center",
  palette: { accent: "#123456" },
  soundOverrides: {},
});

const pack = (id, assetId) => ({
  id,
  name: `Pack ${id}`,
  origin: "device",
  slots: { join: { kind: "asset", assetId } },
});

describe("device theme library", () => {
  let folder;
  let library;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "vertice-theme-library-"));
    library = createThemeLibrary({ folder, now: () => 123 });
  });

  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it("starts empty", async () => {
    assert.deepEqual(await library.loadLibrary(), {
      version: 1,
      themes: [],
      packs: [],
    });
  });

  it("stores assets and serves them with a stable URL", async () => {
    const saved = await library.saveAsset({
      bytes: Buffer.from("PNG"),
      mime: "image/png",
      name: "background.png",
      kind: "background",
    });
    assert.match(saved.id, /^[0-9a-f-]{36}$/);
    assert.equal(saved.url, assetUrl(saved.id));
    assert.equal(assetUrl(saved.id), `vertice-tema://asset/${saved.id}`);
    assert.equal(assetUrl("../evil"), null);

    const read = await library.readAsset(saved.id);
    assert.equal(read.mime, "image/png");
    assert.equal(read.name, "background.png");
    assert.equal(read.bytes.toString(), "PNG");
    assert.equal((await library.readAsset("../evil")), null);
  });

  it("keeps assets referenced by themes or packs", async () => {
    const background = await library.saveAsset({
      bytes: Buffer.from("image"),
      mime: "image/png",
      kind: "background",
    });
    const sound = await library.saveAsset({
      bytes: Buffer.from("sound"),
      mime: "audio/mpeg",
      kind: "sound",
    });
    await library.saveLibrary({
      themes: [theme("theme-1", background.id)],
      packs: [pack("pack-1", sound.id)],
    });

    const loaded = await library.loadLibrary();
    assert.equal(loaded.themes[0].id, "theme-1");
    assert.equal(loaded.packs[0].id, "pack-1");
    assert.ok(await library.readAsset(background.id));
    assert.ok(await library.readAsset(sound.id));
  });

  it("prunes assets that no longer belong to the library", async () => {
    const background = await library.saveAsset({
      bytes: Buffer.from("image"),
      mime: "image/png",
      kind: "background",
    });
    await library.saveLibrary({ themes: [theme("theme-1", background.id)], packs: [] });
    assert.ok(existsSync(join(folder, "assets", background.id)));

    await library.saveLibrary({ themes: [], packs: [] });
    assert.equal(existsSync(join(folder, "assets", background.id)), false);
    assert.equal(await library.readAsset(background.id), null);
  });

  it("removes account metadata from the shared local library", async () => {
    await library.saveLibrary({
      themes: [
        {
          ...theme("theme-1", undefined),
          sync: { state: "synced", remoteId: "remote-1", accountId: "a" },
        },
      ],
      packs: [],
    });
    const loaded = await library.loadLibrary();
    assert.equal(loaded.themes[0].sync, undefined);
  });

  it("supports byte ranges for media", async () => {
    const saved = await library.saveAsset({
      bytes: Buffer.from("0123456789"),
      mime: "audio/mpeg",
      kind: "sound",
    });
    const partial = await library.openAsset(saved.id, "bytes=2-5");
    assert.equal(partial.status, 206);
    assert.equal(partial.start, 2);
    assert.equal(partial.end, 5);
    assert.equal(partial.bytes.toString(), "2345");

    const invalid = await library.openAsset(saved.id, "bytes=99-100");
    assert.equal(invalid.status, 416);
  });

  it("rejects unsupported and oversized assets", async () => {
    await assert.rejects(
      library.saveAsset({
        bytes: Buffer.from("x"),
        mime: "text/plain",
        kind: "sound",
      }),
      /Unsupported audio type/,
    );
    await assert.rejects(
      library.saveAsset({
        bytes: Buffer.alloc(2 * 1024 * 1024 + 1),
        mime: "audio/mpeg",
        kind: "sound",
      }),
      /too large/i,
    );
  });

  it("stores preferences per scope", async () => {
    await library.savePreferences("local:guest", {
      activeId: "preset-vertice",
      selectedPackId: null,
    });
    await library.savePreferences("local:user-a", {
      activeId: "theme-1",
      selectedPackId: "pack-1",
    });
    assert.deepEqual(await library.loadPreferences("local:guest"), {
      activeId: "preset-vertice",
      selectedPackId: null,
    });
    assert.deepEqual(await library.loadPreferences("local:user-a"), {
      activeId: "theme-1",
      selectedPackId: "pack-1",
    });
    assert.equal(await library.loadPreferences("local:missing"), null);
  });

  it("keeps the migration marker in the main-process folder", async () => {
    assert.equal(await library.migrationState(), 0);
    await library.markMigrated();
    assert.equal(
      await library.migrationState(),
      THEME_LIBRARY_MIGRATION_VERSION,
    );
  });
});
