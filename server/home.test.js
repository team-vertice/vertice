import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { after, before, describe, it } from "node:test";
import { createHomeStore } from "./home/store.js";

let folder;
let store;
let clock = 1234;

before(() => {
  folder = mkdtempSync(join(tmpdir(), "vertice-home-"));
  store = createHomeStore({ folder, now: () => clock++ });
});

after(() => {
  rmSync(folder, { recursive: true, force: true });
});

const stream = (text) => Readable.from(Buffer.from(text));

describe("server home store", () => {
  it("starts with an empty hero and no topics", async () => {
    const content = await store.publicContent();
    assert.deepEqual(content.hero, {
      eyebrow: "",
      title: "",
      description: "",
      media: null,
    });
    assert.deepEqual(content.topics, []);
  });

  it("saves the hero and normalizes topic text and links", async () => {
    const saved = await store.save({
      hero: {
        eyebrow: "  sala de voz  ",
        title: "  Encontre seu ritmo.  ",
        description: "  Texto da tela inicial.  ",
      },
      topics: [
        {
          icon: "◌",
          title: "Escolha uma sala",
          description: "Entre por código.",
          link: { label: "Abrir salas", url: "/sala/abc" },
        },
        { title: "", description: "", media: null },
        {
          icon: "!",
          title: "Site",
          link: { label: "Site", url: "javascript:alert(1)" },
        },
      ],
    });

    assert.equal(saved.hero.eyebrow, "sala de voz");
    assert.equal(saved.hero.title, "Encontre seu ritmo.");
    assert.equal(saved.topics.length, 2);
    assert.equal(saved.topics[0].link.url, "/sala/abc");
    assert.equal(saved.topics[1].link, null);

    const publicContent = await store.publicContent();
    assert.equal(publicContent.revision, 1234);
    assert.equal(publicContent.hero.title, "Encontre seu ritmo.");
  });

  it("stores images and videos and exposes immutable URLs", async () => {
    const image = await store.saveAsset({
      stream: stream("png"),
      mime: "image/png",
    });
    assert.equal(image.kind, "image");
    assert.equal(image.mime, "image/png");

    const video = await store.saveAsset({
      stream: stream("mp4"),
      mime: "video/mp4",
    });
    assert.equal(video.kind, "video");

    await store.save({
      hero: {
        title: "Com mídia",
        media: { id: image.id, kind: "image", mime: "image/png" },
      },
      topics: [
        {
          title: "Vídeo",
          media: { id: video.id, kind: "video", mime: "video/mp4" },
        },
      ],
    });

    const publicContent = await store.publicContent();
    assert.equal(publicContent.hero.media.url, `/home/assets/${image.id}`);
    assert.equal(publicContent.topics[0].media.url, `/home/assets/${video.id}`);

    const opened = await store.openAsset(image.id);
    assert.equal(opened.mime, "image/png");
    assert.equal(opened.size, 3);
    const chunks = [];
    for await (const chunk of opened.stream) chunks.push(chunk);
    assert.equal(Buffer.concat(chunks).toString(), "png");
  });

  it("rejects a save based on an old revision", async () => {
    const current = await store.publicContent();
    await store.save({ hero: { title: "Mais novo" } });
    await assert.rejects(
      () => store.save({ revision: current.revision, hero: { title: "Antigo" } }),
      /alterada em outro lugar/,
    );
  });

  it("rejects references to media that was never uploaded", async () => {
    await assert.rejects(
      () =>
        store.save({
          hero: {
            title: "Quebrado",
            media: {
              id: "00000000-0000-4000-8000-000000000000",
              kind: "image",
              mime: "image/png",
            },
          },
        }),
      /Mídia não encontrada/,
    );
  });

  it("prunes assets that are no longer referenced", async () => {
    const used = await store.saveAsset({
      stream: stream("1"),
      mime: "image/webp",
    });
    const orphan = await store.saveAsset({
      stream: stream("2"),
      mime: "image/webp",
    });

    await store.save({
      hero: {
        title: "Só uma mídia",
        media: { id: used.id, kind: "image", mime: "image/webp" },
      },
    });

    const kept = await store.openAsset(used.id);
    assert.ok(kept);
    for await (const _chunk of kept.stream) {
      // Consume the stream so the test does not leave an open file behind.
    }
    assert.equal(await store.openAsset(orphan.id), null);
  });

  it("accepts images, GIFs and videos, inferring the type from the name", async () => {
    const gif = await store.saveAsset({
      stream: stream("gif"),
      mime: "image/gif",
    });
    assert.equal(gif.kind, "image");
    assert.equal(gif.mime, "image/gif");

    const byName = await store.saveAsset({
      stream: stream("gif2"),
      mime: "application/octet-stream",
      name: "animacao.GIF",
    });
    assert.equal(byName.kind, "image");
    assert.equal(byName.mime, "image/gif");

    const video = await store.saveAsset({
      stream: stream("mp4"),
      mime: "",
      name: "video.mp4",
    });
    assert.equal(video.kind, "video");
    assert.equal(video.mime, "video/mp4");

    const matroska = await store.saveAsset({
      stream: stream("mkv"),
      mime: "video/x-matroska",
      name: "video.mkv",
    });
    assert.equal(matroska.kind, "video");
  });

  it("rejects unsupported formats", async () => {
    await assert.rejects(
      () =>
        store.saveAsset({ stream: stream("text"), mime: "text/plain" }),
      /Formato não suportado/,
    );
    await assert.rejects(
      () =>
        store.saveAsset({
          stream: stream("<svg/>"),
          mime: "image/svg+xml",
          name: "image.svg",
        }),
      /Formato não suportado/,
    );
  });
});
