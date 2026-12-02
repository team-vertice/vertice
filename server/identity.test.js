import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { after, describe, it } from "node:test";
import { createDiskStorage } from "./chat/storage.js";
import { createServerIdentity } from "./identity.js";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl9sAAAAASUVORK5CYII=",
  "base64",
);

const folders = [];
function setup() {
  const folder = mkdtempSync(join(tmpdir(), "vertice-identity-"));
  folders.push(folder);
  const storage = createDiskStorage(join(folder, "avatars"));
  return {
    folder,
    storage,
    identity: createServerIdentity({ folder, avatarStorage: storage }),
  };
}

after(() => {
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

describe("server identity", () => {
  it("keeps the name and icon across restarts", async () => {
    const { folder, storage, identity } = setup();
    identity.setName("  Servidor do César  ");
    const saved = await identity.saveIcon({
      stream: Readable.from(PNG),
      mime: "image/png",
      declaredSize: PNG.length,
    });
    assert.equal(saved.name, "Servidor do César");
    assert.match(saved.icon, /^\/avatar\/[0-9a-f-]{36}\.png$/);

    const again = createServerIdentity({ folder, avatarStorage: storage });
    assert.deepEqual(again.get(), saved);
    const id = /^\/avatar\/([0-9a-f-]{36})\./.exec(saved.icon)[1];
    const opened = await storage.open(id);
    assert.equal(opened.size, PNG.length);
  });

  it("limits the name and falls back to empty", () => {
    const { identity } = setup();
    assert.equal(identity.setName("x".repeat(80)).name.length, 48);
    assert.equal(identity.setName("   ").name, "");
    assert.equal(identity.setName(null).name, "");
  });

  it("rejects unsupported images without writing anything", async () => {
    const { identity } = setup();
    await assert.rejects(
      identity.saveIcon({
        stream: Readable.from(Buffer.from("not an image")),
        mime: "image/svg+xml",
      }),
      (error) => error.code === "formato",
    );
    assert.equal(identity.get().icon, null);
  });

  it("deletes the previous icon when replacing and when removing", async () => {
    const { storage, identity } = setup();
    const first = await identity.saveIcon({
      stream: Readable.from(PNG),
      mime: "image/png",
    });
    const firstId = /^\/avatar\/([0-9a-f-]{36})\./.exec(first.icon)[1];
    const second = await identity.saveIcon({
      stream: Readable.from(PNG),
      mime: "image/webp",
    });
    const secondId = /^\/avatar\/([0-9a-f-]{36})\./.exec(second.icon)[1];
    assert.notEqual(firstId, secondId);
    await assert.rejects(storage.open(firstId));

    const removed = await identity.removeIcon();
    assert.equal(removed.icon, null);
    await assert.rejects(storage.open(secondId));
  });

  it("ignores an icon path outside the avatar route", () => {
    const { folder, storage } = setup();
    writeFileSync(
      join(folder, "identidade.json"),
      JSON.stringify({ name: "Teste", icon: "/etc/passwd" }),
    );
    const identity = createServerIdentity({ folder, avatarStorage: storage });
    assert.deepEqual(identity.get(), { name: "Teste", icon: null });
  });

  it("refuses to save an icon when there is no storage", async () => {
    const folder = mkdtempSync(join(tmpdir(), "vertice-identity-"));
    folders.push(folder);
    const identity = createServerIdentity({ folder });
    await assert.rejects(
      identity.saveIcon({ stream: Readable.from(PNG), mime: "image/png" }),
      (error) => error.code === "storage",
    );
    assert.equal(existsSync(join(folder, "identidade.json")), false);
  });
});
