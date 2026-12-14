// Server-side home screen content. The admin panel edits a hero block and a
// list of topics; images, GIFs and videos live in the same media storage used
// by chat/themes. The catalog is a small JSON file, like the theme catalog.
import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { mkdir } from "node:fs/promises";
import { FileTooLarge, createDiskStorage } from "../chat/storage.js";
import { createSerial } from "../../shared/serial.js";
import {
  HOME_IMAGE_MIME,
  HOME_VIDEO_MIME,
  MAX_HOME_IMAGE_BYTES,
  MAX_HOME_VIDEO_BYTES,
  inferHomeMedia,
} from "../../shared/home.js";

export const MAX_HOME_TOPICS = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class HomeError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const invalid = (message) => new HomeError("invalid", message);

function assetUrl(id) {
  return `/home/assets/${encodeURIComponent(id)}`;
}

function emptyContent() {
  return {
    revision: 0,
    hero: { eyebrow: "", title: "", description: "", media: null },
    topics: [],
    assets: {},
  };
}

function catalogInFile(file) {
  const read = () => {
    try {
      const parsed = JSON.parse(readFileSync(file, "utf8"));
      const base = emptyContent();
      return {
        ...base,
        ...parsed,
        hero: { ...base.hero, ...(parsed.hero ?? {}) },
        topics: Array.isArray(parsed.topics) ? parsed.topics : [],
        assets:
          parsed.assets && typeof parsed.assets === "object"
            ? parsed.assets
            : {},
      };
    } catch {
      return emptyContent();
    }
  };
  const write = async (value) => {
    await mkdir(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2));
    renameSync(`${file}.tmp`, file);
  };
  return { list: async () => read(), save: write };
}

function text(value, max) {
  return String(value ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);
}

function cleanMedia(value) {
  if (!value || typeof value !== "object") return null;
  const id = String(value.id ?? "");
  if (!UUID.test(id)) return null;
  const kind = value.kind === "video" ? "video" : value.kind === "image" ? "image" : null;
  if (!kind) return null;
  const mime = String(value.mime ?? "").split(";")[0].trim().toLowerCase();
  if (kind === "image" && !HOME_IMAGE_MIME.has(mime)) return null;
  if (kind === "video" && !HOME_VIDEO_MIME.has(mime)) return null;
  return { id, kind, mime };
}

function cleanUrl(value) {
  const raw = String(value ?? "").trim().slice(0, 500);
  if (!raw) return "";
  // Same-origin links are useful for room invites and docs shipped with the app.
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  try {
    const url = new URL(raw);
    if (url.protocol === "http:" || url.protocol === "https:") return url.toString();
  } catch {
    // Not an absolute URL.
  }
  return "";
}

function cleanLink(value) {
  if (!value || typeof value !== "object") return null;
  const url = cleanUrl(value.url);
  if (!url) return null;
  return { label: text(value.label, 48), url };
}

function cleanTopic(value) {
  if (!value || typeof value !== "object") return null;
  const topic = {
    id: UUID.test(String(value.id ?? "")) ? String(value.id) : randomUUID(),
    icon: text(value.icon, 16),
    title: text(value.title, 80),
    description: text(value.description, 500),
    media: cleanMedia(value.media),
    link: cleanLink(value.link),
  };
  if (!topic.title && !topic.description && !topic.media && !topic.link)
    return null;
  return topic;
}

function normalize(input = {}) {
  const heroInput = input.hero ?? {};
  const topics = Array.isArray(input.topics) ? input.topics : [];
  const seen = new Set();
  const cleanTopics = [];
  for (const candidate of topics.slice(0, MAX_HOME_TOPICS)) {
    const topic = cleanTopic(candidate);
    if (!topic) continue;
    if (seen.has(topic.id)) topic.id = randomUUID();
    seen.add(topic.id);
    cleanTopics.push(topic);
  }
  return {
    hero: {
      eyebrow: text(heroInput.eyebrow, 48),
      title: text(heroInput.title, 120),
      description: text(heroInput.description, 700),
      media: cleanMedia(heroInput.media),
    },
    topics: cleanTopics,
  };
}

function mediaIds(content) {
  const ids = new Set();
  if (content.hero?.media?.id) ids.add(content.hero.media.id);
  for (const topic of content.topics) if (topic.media?.id) ids.add(topic.media.id);
  return ids;
}

function publicMedia(media) {
  if (!media) return null;
  return { ...media, url: assetUrl(media.id) };
}

function publicContent(data) {
  return {
    version: 1,
    revision: data.revision,
    hero: {
      ...data.hero,
      media: publicMedia(data.hero.media),
    },
    topics: data.topics.map((topic) => ({
      ...topic,
      media: publicMedia(topic.media),
    })),
  };
}

export function createHomeStore({
  folder,
  storage,
  catalog,
  now = Date.now,
} = {}) {
  if (folder) {
    mkdirSync(join(folder, "assets"), { recursive: true });
    storage ??= createDiskStorage(join(folder, "assets"));
    catalog ??= catalogInFile(join(folder, "content.json"));
  }
  if (!storage || !catalog) {
    throw new Error("createHomeStore needs folder, or storage and catalog.");
  }

  const serial = createSerial();

  async function read() {
    return (await catalog.list()) ?? emptyContent();
  }

  async function write(value) {
    await catalog.save(value);
  }

  function verifyMedia(content, assets) {
    for (const media of [content.hero.media, ...content.topics.map((t) => t.media)]) {
      if (!media) continue;
      const asset = assets[media.id];
      if (!asset || asset.kind !== media.kind || asset.mime !== media.mime)
        throw invalid("Mídia não encontrada. Envie o arquivo novamente.");
    }
  }

  async function prune(keep) {
    try {
      for await (const id of storage.list()) {
        if (!keep.has(id)) await storage.delete(id).catch(() => {});
      }
    } catch {
      // Cleanup is best-effort; the catalog is already saved.
    }
  }

  return {
    /** Content as the admin panel edits it (media carries id/kind/mime). */
    async getForAdmin() {
      const data = await read();
      return {
        version: 1,
        revision: data.revision,
        hero: data.hero,
        topics: data.topics,
      };
    },

    /** Public content: media is resolved to immutable asset URLs. */
    async publicContent() {
      return publicContent(await read());
    },

    async save(input = {}) {
      return serial(async () => {
        const data = await read();
        if (
          Object.prototype.hasOwnProperty.call(input, "revision") &&
          Number(input.revision) !== data.revision
        )
          throw new HomeError(
            "conflict",
            "A tela inicial foi alterada em outro lugar. Recarregue antes de salvar.",
          );
        const content = normalize(input);
        verifyMedia(content, data.assets);
        const keep = mediaIds(content);
        const assets = {};
        for (const id of keep) assets[id] = data.assets[id];
        const next = {
          revision: now(),
          hero: content.hero,
          topics: content.topics,
          assets,
        };
        await write(next);
        await prune(keep);
        return {
          version: 1,
          revision: next.revision,
          hero: next.hero,
          topics: next.topics,
        };
      });
    },

    async saveAsset({ stream, mime, name, declaredSize }) {
      const clean = inferHomeMedia({ mime, name });
      if (!clean) throw invalid("Formato não suportado. Envie imagem, GIF ou vídeo.");
      const limit =
        clean.kind === "video" ? MAX_HOME_VIDEO_BYTES : MAX_HOME_IMAGE_BYTES;
      let saved;
      try {
        saved = await storage.save(stream, limit, declaredSize);
      } catch (cause) {
        if (cause instanceof FileTooLarge)
          throw new HomeError("too-large", "Arquivo maior que o limite.");
        throw cause;
      }
      return serial(async () => {
        const data = await read();
        data.assets[saved.id] = {
          kind: clean.kind,
          mime: clean.mime,
          size: saved.size,
        };
        await write(data);
        return {
          id: saved.id,
          kind: clean.kind,
          mime: clean.mime,
          size: saved.size,
        };
      });
    },

    async openAsset(id, range) {
      if (!UUID.test(String(id ?? ""))) return null;
      const data = await read();
      const asset = data.assets[id];
      if (!asset) return null;
      try {
        const opened = await storage.open(id, range);
        return {
          stream: opened.stream,
          size: opened.size,
          mime: asset.mime,
          kind: asset.kind,
        };
      } catch {
        return null;
      }
    },

    async deleteAsset(id) {
      if (!UUID.test(String(id ?? ""))) return false;
      return serial(async () => {
        const data = await read();
        if (!data.assets[id]) return false;
        delete data.assets[id];
        await write(data);
        await storage.delete(id).catch(() => {});
        return true;
      });
    },
  };
}
