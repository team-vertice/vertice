// Server-side theme store. Event themes are managed by the admin panel; the
// same module can publish themes from a local host. Account themes live in the
// accounts database and are private to their owner.
import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { FileTooLarge, createDiskStorage } from "../chat/storage.js";
import { sanitizeUpload } from "../uploads/sanitize.js";
import { createSerial } from "../../shared/serial.js";
import {
  AUDIO_MIME,
  IMAGE_MIME,
  MAX_GIF_BYTES,
  MAX_IMAGE_BYTES,
  MAX_SOUND_BYTES,
  cleanAdvancedTheme,
} from "../../shared/theme.js";

export const SOUND_SLOTS = [
  "join",
  "move",
  "leave",
  "micOn",
  "micOff",
  "deafenOn",
  "deafenOff",
  "screen",
  "shake",
  "notification",
];

export class ThemeError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const invalid = (message) => new ThemeError("invalid", message);

function cleanName(value) {
  return String(value ?? "").trim().slice(0, 64);
}

function assetUrl(themeId, assetId) {
  return `/themes/${encodeURIComponent(themeId)}/${encodeURIComponent(assetId)}`;
}

function catalogInFile(file) {
  const read = () => {
    try {
      const parsed = JSON.parse(readFileSync(file, "utf8"));
      return {
        themes: Array.isArray(parsed.themes) ? parsed.themes : [],
        packs: Array.isArray(parsed.packs) ? parsed.packs : [],
      };
    } catch {
      return { themes: [], packs: [] };
    }
  };
  const write = (value) => {
    writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2));
    renameSync(`${file}.tmp`, file);
  };
  return {
    list: async () => read(),
    save: async (value) => write(value),
  };
}

function activeWindow(item, now) {
  if (!item || item.disabled) return false;
  if (item.startsAt && item.startsAt > now) return false;
  if (item.endsAt && item.endsAt < now) return false;
  return true;
}

function publicAdvanced(item, theme) {
  const advanced = theme.advanced;
  if (!advanced?.assets) return advanced;
  return {
    ...advanced,
    assets: advanced.assets.map((asset, index) => {
      const stored = item.assets?.[`advanced:${index}`];
      if (!stored) return asset;
      return {
        ...asset,
        id: stored.id,
        mime: stored.mime || asset.mime,
        size: Number(stored.size) || asset.size,
        url: assetUrl(item.id, stored.id),
      };
    }),
  };
}

function publicTheme(item) {
  const theme = item.theme ?? {};
  let background = theme.background ?? { kind: "solid", color: "#101312" };
  if (background.kind === "media" && background.assetId) {
    background = {
      kind: "media",
      url: assetUrl(item.id, background.assetId),
      mime: background.mime ?? "image/*",
    };
  }
  const soundOverrides = {};
  for (const [slot, source] of Object.entries(theme.soundOverrides ?? {})) {
    if (source?.assetId)
      soundOverrides[slot] = {
        kind: "url",
        url: assetUrl(item.id, source.assetId),
      };
    else if (source?.kind === "builtin" && source.file)
      soundOverrides[slot] = { kind: "builtin", file: String(source.file) };
    else if (source?.url) soundOverrides[slot] = source;
  }
  const advanced = publicAdvanced(item, theme);
  return {
    id: item.id,
    name: item.name,
    // Changes whenever the admin edits the theme. The client uses it to decide
    // whether a refusal still applies to the current version of the theme.
    revision: item.updatedAt ?? item.createdAt ?? 0,
    origin: item.local ? "local-host" : "server-event",
    background,
    overlay: Number(theme.overlay ?? 0),
    blur: Number(theme.blur ?? 0),
    fit: theme.fit === "contain" ? "contain" : "cover",
    position: theme.position ?? "center",
    palette: theme.palette,
    ...(advanced ? { advanced } : {}),
    soundPackId: theme.soundPackId ?? null,
    soundOverrides,
    forced: Boolean(item.forced),
    startsAt: item.startsAt ?? undefined,
    endsAt: item.endsAt ?? undefined,
  };
}

function publicPack(item) {
  const slots = {};
  for (const [slot, source] of Object.entries(item.slots ?? {})) {
    if (source?.assetId)
      slots[slot] = { kind: "url", url: assetUrl(item.id, source.assetId) };
    else if (source?.url) slots[slot] = source;
  }
  return { id: item.id, name: item.name, origin: "server", slots };
}

export function createThemeStore({
  folder,
  storage,
  catalog,
  maxThemes = 200,
  now = Date.now,
} = {}) {
  if (folder) {
    mkdirSync(join(folder, "assets"), { recursive: true });
    storage ??= createDiskStorage(join(folder, "assets"));
    catalog ??= catalogInFile(join(folder, "catalog.json"));
  }
  if (!storage || !catalog) throw new Error("createThemeStore needs folder, or storage and catalog.");

  const serial = createSerial();

  async function read() {
    return (await catalog.list()) ?? { themes: [], packs: [] };
  }

  async function write(value) {
    await catalog.save(value);
  }

  async function findTheme(id) {
    const data = await read();
    return data.themes.find((item) => item.id === id) ?? null;
  }

  function themePayload(input) {
    const theme = input.theme ?? input;
    let advanced;
    try {
      advanced = cleanAdvancedTheme(theme.advanced);
    } catch {
      throw invalid("Invalid advanced theme.");
    }
    return {
      background: theme.background ?? { kind: "solid", color: "#101312" },
      overlay: Math.max(0, Math.min(80, Number(theme.overlay) || 0)),
      blur: Math.max(0, Math.min(24, Number(theme.blur) || 0)),
      fit: theme.fit === "contain" ? "contain" : "cover",
      position: String(theme.position ?? "center").slice(0, 24),
      palette: theme.palette ?? undefined,
      ...(advanced ? { advanced } : {}),
      soundPackId: theme.soundPackId ?? null,
      soundOverrides: theme.soundOverrides ?? {},
    };
  }

  return {
    listAll: async () => read(),

    async publicList(at = now()) {
      const data = await read();
      const themes = data.themes
        .filter((item) => activeWindow(item, at))
        .sort((a, b) => Number(b.forced) - Number(a.forced))
        .map(publicTheme);
      const packs = data.packs
        .filter((item) => !item.disabled)
        .map(publicPack);
      const forced = themes.find((theme) => theme.forced)?.id ?? null;
      return { version: 1, themes, packs, forced };
    },

    async createTheme(input = {}) {
      const data = await read();
      if (data.themes.length >= maxThemes) throw invalid("Too many themes.");
      const id = String(input.id ?? randomUUID());
      if (data.themes.some((item) => item.id === id)) throw invalid("Theme id already exists.");
      const item = {
        id,
        name: cleanName(input.name) || "Theme",
        startsAt: input.startsAt ? Number(input.startsAt) : null,
        endsAt: input.endsAt ? Number(input.endsAt) : null,
        forced: Boolean(input.forced),
        disabled: Boolean(input.disabled),
        local: Boolean(input.local),
        theme: themePayload(input),
        assets: {},
        createdAt: now(),
        updatedAt: now(),
      };
      data.themes.push(item);
      await write(data);
      return item;
    },

    async updateTheme(id, input = {}) {
      const data = await read();
      const item = data.themes.find((theme) => theme.id === id);
      if (!item) throw new ThemeError("not-found", "Theme not found.");
      if (input.name !== undefined) item.name = cleanName(input.name) || item.name;
      if (input.startsAt !== undefined)
        item.startsAt = input.startsAt ? Number(input.startsAt) : null;
      if (input.endsAt !== undefined)
        item.endsAt = input.endsAt ? Number(input.endsAt) : null;
      if (input.forced !== undefined) item.forced = Boolean(input.forced);
      if (input.disabled !== undefined) item.disabled = Boolean(input.disabled);
      if (input.local !== undefined) item.local = Boolean(input.local);
      if (input.theme !== undefined) {
        const nextTheme = themePayload(input);
        const previousAssets = item.assets ?? {};
        const advancedById = new Map();
        for (const [key, asset] of Object.entries(previousAssets)) {
          if (key.startsWith("advanced:") && asset?.id)
            advancedById.set(asset.id, asset);
        }
        const nextStored = {};
        for (const [key, asset] of Object.entries(previousAssets)) {
          if (!key.startsWith("advanced:")) nextStored[key] = asset;
        }
        const keptIds = new Set();
        for (const [index, asset] of (
          nextTheme.advanced?.assets ?? []
        ).entries()) {
          const stored = advancedById.get(String(asset.id ?? ""));
          if (!stored) continue;
          nextStored[`advanced:${index}`] = stored;
          keptIds.add(stored.id);
        }
        item.assets = nextStored;
        item.theme = nextTheme;
        item.updatedAt = now();
        await write(data);
        const removed = [...advancedById.values()]
          .map((asset) => asset.id)
          .filter((assetId) => assetId && !keptIds.has(assetId));
        await Promise.allSettled(
          removed.map((assetId) => storage.delete(assetId)),
        );
        return item;
      }
      item.updatedAt = now();
      await write(data);
      return item;
    },

    async duplicateTheme(id, input = {}) {
      const data = await read();
      const source = data.themes.find((item) => item.id === id);
      if (!source) throw new ThemeError("not-found", "Theme not found.");
      if (data.themes.length >= maxThemes) throw invalid("Too many themes.");
      const copy = JSON.parse(JSON.stringify(source));
      copy.id = randomUUID();
      copy.name = cleanName(input.name) || `${source.name} (copy)`;
      copy.startsAt =
        input.startsAt !== undefined
          ? input.startsAt
            ? Number(input.startsAt)
            : null
          : (source.startsAt ?? null);
      copy.endsAt =
        input.endsAt !== undefined
          ? input.endsAt
            ? Number(input.endsAt)
            : null
          : (source.endsAt ?? null);
      copy.forced = false;
      copy.disabled = false;
      copy.createdAt = now();
      copy.updatedAt = now();
      // Assets are shared storage keyed by id; copy the files and point the
      // duplicate to the new ids so deleting the original does not break it.
      const assets = {};
      for (const [key, asset] of Object.entries(source.assets ?? {})) {
        try {
          const opened = await storage.open(asset.id);
          const limit = Number(asset.size ?? opened.size) + 1;
          const cleaned = await sanitizeUpload(opened.stream, {
            mime: asset.mime,
            byteLimit: limit,
          });
          const saved = await storage.save(
            cleaned.stream,
            limit,
            cleaned.size,
          );
          assets[key] = {
            id: saved.id,
            mime: asset.mime,
            size: saved.size,
          };
          if (key === "background" && copy.theme?.background) {
            copy.theme.background.assetId = saved.id;
          } else if (key.startsWith("sound:") && copy.theme?.soundOverrides) {
            const slot = key.slice("sound:".length);
            if (copy.theme.soundOverrides[slot]) {
              copy.theme.soundOverrides[slot].assetId = saved.id;
            }
          } else if (key.startsWith("advanced:")) {
            const index = Number(key.slice("advanced:".length));
            const list = copy.theme?.advanced?.assets;
            if (Array.isArray(list) && list[index]) {
              list[index] = {
                ...list[index],
                id: saved.id,
                mime: asset.mime,
                size: saved.size,
              };
            }
          }
        } catch {
          // A missing asset must not block duplicating the theme itself.
        }
      }
      copy.assets = assets;
      data.themes.push(copy);
      await write(data);
      return copy;
    },

    async deleteTheme(id) {
      const data = await read();
      const item = data.themes.find((theme) => theme.id === id);
      if (!item) return false;
      data.themes = data.themes.filter((theme) => theme.id !== id);
      await write(data);
      await Promise.allSettled(
        Object.values(item.assets ?? {}).map((asset) => storage.delete(asset.id)),
      );
      return true;
    },

    async saveThemeAsset(id, { kind, slot, stream, mime, declaredSize }) {
      const item = await findTheme(id);
      if (!item) throw new ThemeError("not-found", "Theme not found.");
      const cleanMime = String(mime ?? "").split(";")[0].trim().toLowerCase();
      let limit;
      if (kind === "background") {
        if (!IMAGE_MIME.has(cleanMime)) throw invalid("Unsupported image type.");
        limit = cleanMime === "image/gif" ? MAX_GIF_BYTES : MAX_IMAGE_BYTES;
      } else if (kind === "sound") {
        if (!SOUND_SLOTS.includes(slot)) throw invalid("Unknown sound slot.");
        if (!AUDIO_MIME.has(cleanMime)) throw invalid("Unsupported audio type.");
        limit = MAX_SOUND_BYTES;
      } else if (kind === "advanced") {
        const index = Number(slot);
        if (!Number.isInteger(index) || index < 0 || index >= 128)
          throw invalid("Invalid advanced asset index.");
        if (!IMAGE_MIME.has(cleanMime)) throw invalid("Unsupported image type.");
        limit = cleanMime === "image/gif" ? MAX_GIF_BYTES : MAX_IMAGE_BYTES;
      } else {
        throw invalid("Unknown asset kind.");
      }
      let saved;
      try {
        const cleaned = await sanitizeUpload(stream, {
          mime: cleanMime,
          byteLimit: limit,
        });
        saved = await storage.save(cleaned.stream, limit, cleaned.size);
      } catch (cause) {
        if (cause instanceof FileTooLarge)
          throw new ThemeError("too-large", "File is too large.");
        throw cause;
      }
      return serial(async () => {
        const data = await read();
        const current = data.themes.find((theme) => theme.id === id);
        if (!current) throw new ThemeError("not-found", "Theme not found.");
        current.assets ??= {};
        const key =
          kind === "background"
            ? "background"
            : kind === "sound"
              ? `sound:${slot}`
              : `advanced:${Number(slot)}`;
        current.assets[key] = {
          id: saved.id,
          mime: cleanMime,
          size: saved.size,
        };
        if (kind === "background") {
          current.theme.background = {
            kind: "media",
            assetId: saved.id,
            mime: cleanMime,
          };
        } else if (kind === "sound") {
          current.theme.soundOverrides ??= {};
          current.theme.soundOverrides[slot] = { assetId: saved.id };
        } else {
          const index = Number(slot);
          const list = current.theme.advanced?.assets;
          if (Array.isArray(list) && list[index]) {
            list[index] = {
              ...list[index],
              id: saved.id,
              mime: cleanMime,
              size: saved.size,
            };
          }
        }
        current.updatedAt = now();
        await write(data);
        return {
          id: saved.id,
          url: assetUrl(id, saved.id),
          mime: cleanMime,
          size: saved.size,
        };
      });
    },

    async createPack(input = {}) {
      const data = await read();
      const id = String(input.id ?? randomUUID());
      if (data.packs.some((item) => item.id === id)) throw invalid("Pack id already exists.");
      const item = {
        id,
        name: cleanName(input.name) || "Sound pack",
        slots: {},
        assets: {},
        createdAt: now(),
        updatedAt: now(),
      };
      data.packs.push(item);
      await write(data);
      return item;
    },

    async updatePack(id, input = {}) {
      const data = await read();
      const item = data.packs.find((pack) => pack.id === id);
      if (!item) throw new ThemeError("not-found", "Pack not found.");
      if (input.name !== undefined) item.name = cleanName(input.name) || item.name;
      if (input.disabled !== undefined) item.disabled = Boolean(input.disabled);
      item.updatedAt = now();
      await write(data);
      return item;
    },

    async deletePack(id) {
      const data = await read();
      const item = data.packs.find((pack) => pack.id === id);
      if (!item) return false;
      data.packs = data.packs.filter((pack) => pack.id !== id);
      await write(data);
      await Promise.allSettled(
        Object.values(item.assets ?? {}).map((asset) => storage.delete(asset.id)),
      );
      return true;
    },

    async savePackAsset(id, { slot, stream, mime, declaredSize }) {
      if (!SOUND_SLOTS.includes(slot)) throw invalid("Unknown sound slot.");
      const cleanMime = String(mime ?? "").split(";")[0].trim().toLowerCase();
      if (!AUDIO_MIME.has(cleanMime)) throw invalid("Unsupported audio type.");
      let saved;
      try {
        const cleaned = await sanitizeUpload(stream, {
          mime: cleanMime,
          byteLimit: MAX_SOUND_BYTES,
        });
        saved = await storage.save(cleaned.stream, MAX_SOUND_BYTES, cleaned.size);
      } catch (cause) {
        if (cause instanceof FileTooLarge)
          throw new ThemeError("too-large", "File is too large.");
        throw cause;
      }
      return serial(async () => {
        const data = await read();
        const pack = data.packs.find((item) => item.id === id);
        if (!pack) throw new ThemeError("not-found", "Pack not found.");
        pack.assets ??= {};
        pack.assets[slot] = { id: saved.id, mime: cleanMime, size: saved.size };
        pack.slots[slot] = { assetId: saved.id };
        pack.updatedAt = now();
        await write(data);
        return {
          id: saved.id,
          url: assetUrl(id, saved.id),
          mime: cleanMime,
          size: saved.size,
        };
      });
    },

    async openAsset(ownerId, assetId, range) {
      const data = await read();
      const item =
        data.themes.find((theme) => theme.id === ownerId) ??
        data.packs.find((pack) => pack.id === ownerId);
      if (!item) return null;
      const asset = Object.values(item.assets ?? {}).find(
        (entry) => entry.id === assetId,
      );
      if (!asset) return null;
      const opened = await storage.open(assetId, range);
      return { ...opened, mime: asset.mime };
    },
  };
}
