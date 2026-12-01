// Device theme library. It lives in the Electron main process (userData), not
// in the page storage: localStorage/IndexedDB are tied to the origin, and the
// embedded server may change ports. This is the canonical local library for
// every account on this device.
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const VERSION = 1;
const MIGRATION_VERSION = 1;

const IMAGE_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/avif",
  "image/gif",
]);
const AUDIO_MIME = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
  "audio/mp4",
]);

const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
const MAX_GIF_BYTES = 30 * 1024 * 1024;
const MAX_SOUND_BYTES = 2 * 1024 * 1024;

const ASSET_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const MAX_SCOPE_LENGTH = 512;

const cleanMime = (value) =>
  String(value ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();

const cleanName = (value, fallback) =>
  String(value ?? fallback)
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 160) || fallback;

function readJson(file, fallback) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(temporary, file);
}

function writeBytes(file, bytes) {
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(temporary, bytes);
  renameSync(temporary, file);
}

const isTheme = (value) =>
  Boolean(value) &&
  typeof value === "object" &&
  typeof value.id === "string" &&
  typeof value.name === "string" &&
  Boolean(value.background) &&
  typeof value.overlay === "number" &&
  typeof value.blur === "number";

const isPack = (value) =>
  Boolean(value) &&
  typeof value === "object" &&
  typeof value.id === "string" &&
  typeof value.name === "string" &&
  Boolean(value.slots) &&
  typeof value.slots === "object";

function stripAccountMetadata(theme) {
  const { sync: _sync, ...local } = theme;
  return local;
}

function cleanLibrary(input) {
  const themes = Array.isArray(input?.themes)
    ? input.themes.filter(isTheme).map(stripAccountMetadata)
    : [];
  const packs = Array.isArray(input?.packs)
    ? input.packs.filter(isPack).map(({ sync: _sync, ...pack }) => pack)
    : [];
  return { version: VERSION, themes, packs };
}

function referencedAssetIds(library) {
  const ids = new Set();
  for (const theme of library.themes) {
    if (theme.background?.kind === "media" && theme.background.assetId)
      ids.add(theme.background.assetId);
    for (const source of Object.values(theme.soundOverrides ?? {}))
      if (source?.kind === "asset" && source.assetId) ids.add(source.assetId);
  }
  for (const pack of library.packs)
    for (const source of Object.values(pack.slots ?? {}))
      if (source?.kind === "asset" && source.assetId) ids.add(source.assetId);
  return ids;
}

function safeAssetId(id) {
  const text = String(id ?? "");
  return ASSET_ID.test(text) ? text : null;
}

function parseRange(header, size) {
  const text = String(header ?? "").trim();
  const match = /^bytes=(\d*)-(\d*)$/i.exec(text);
  if (!match) return null;
  let start = match[1] ? Number(match[1]) : null;
  let end = match[2] ? Number(match[2]) : null;
  if (start === null && end === null) return null;
  if (start === null) {
    // Suffix range: the last N bytes.
    const length = Math.min(Number(end), size);
    start = size - length;
    end = size - 1;
  } else {
    end = end === null ? size - 1 : Math.min(end, size - 1);
  }
  if (start < 0 || end < start || start >= size) return null;
  return { start, end };
}

export function assetIdFor(id) {
  return safeAssetId(id);
}

export function assetUrl(id) {
  const safe = safeAssetId(id);
  return safe ? `vertice-tema://asset/${encodeURIComponent(safe)}` : null;
}

export function createThemeLibrary({ folder, now = Date.now } = {}) {
  if (!folder) throw new Error("createThemeLibrary needs a folder.");
  const assetsFolder = join(folder, "assets");
  const preferencesFolder = join(folder, "preferences");
  mkdirSync(assetsFolder, { recursive: true });
  mkdirSync(preferencesFolder, { recursive: true });

  const libraryFile = join(folder, "library.json");
  const assetsFile = join(folder, "assets.json");
  const migrationFile = join(folder, "migration.json");

  let queue = Promise.resolve();
  const serial = (task) => {
    const result = queue.then(task, task);
    queue = result.catch(() => {});
    return result;
  };

  function readAssets() {
    const parsed = readJson(assetsFile, null);
    const assets = parsed?.assets;
    return assets && typeof assets === "object" ? assets : {};
  }

  function writeAssets(assets) {
    writeJson(assetsFile, { version: VERSION, assets });
  }

  function prune(keep) {
    const assets = readAssets();
    for (const [id, metadata] of Object.entries(assets)) {
      if (keep.has(id)) continue;
      try {
        unlinkSync(join(assetsFolder, id));
      } catch {
        /* already gone */
      }
      delete assets[id];
    }
    writeAssets(assets);
  }

  return {
    folder,

    async loadLibrary() {
      const parsed = readJson(libraryFile, null);
      return cleanLibrary(parsed);
    },

    async saveLibrary(input) {
      return serial(async () => {
        const library = cleanLibrary(input);
        writeJson(libraryFile, library);
        prune(referencedAssetIds(library));
        return library;
      });
    },

    async saveAsset({ bytes, mime, name, kind } = {}) {
      const normalizedMime = cleanMime(mime);
      let limit;
      if (kind === "sound" || (!kind && normalizedMime.startsWith("audio/"))) {
        if (!AUDIO_MIME.has(normalizedMime))
          throw new Error("Unsupported audio type.");
        limit = MAX_SOUND_BYTES;
      } else if (
        kind === "background" ||
        kind === "image" ||
        (!kind && normalizedMime.startsWith("image/"))
      ) {
        if (!IMAGE_MIME.has(normalizedMime))
          throw new Error("Unsupported image type.");
        limit = normalizedMime === "image/gif" ? MAX_GIF_BYTES : MAX_IMAGE_BYTES;
      } else {
        throw new Error("Unknown asset kind.");
      }
      const data = Buffer.isBuffer(bytes)
        ? bytes
        : bytes instanceof ArrayBuffer
          ? Buffer.from(bytes)
          : Buffer.from(bytes);
      if (!data.length) throw new Error("Empty asset.");
      if (data.length > limit) throw new Error("File is too large.");

      return serial(async () => {
        const id = randomUUID();
        const safeName = cleanName(name, "theme-asset");
        writeBytes(join(assetsFolder, id), data);
        const assets = readAssets();
        assets[id] = {
          mime: normalizedMime,
          name: safeName,
          size: data.length,
          createdAt: now(),
        };
        writeAssets(assets);
        return {
          id,
          url: assetUrl(id),
          mime: normalizedMime,
          name: safeName,
          size: data.length,
        };
      });
    },

    async readAsset(id) {
      const safe = safeAssetId(id);
      if (!safe) return null;
      const assets = readAssets();
      const metadata = assets[safe];
      const file = join(assetsFolder, safe);
      if (!metadata || !existsSync(file)) return null;
      return {
        id: safe,
        bytes: readFileSync(file),
        mime: metadata.mime,
        name: metadata.name,
        size: Number(metadata.size) || statSync(file).size,
      };
    },

    async openAsset(id, rangeHeader = null) {
      const safe = safeAssetId(id);
      if (!safe) return null;
      const assets = readAssets();
      const metadata = assets[safe];
      const file = join(assetsFolder, safe);
      if (!metadata || !existsSync(file)) return null;
      const size = statSync(file).size;
      const range = rangeHeader ? parseRange(rangeHeader, size) : null;
      if (rangeHeader && !range) {
        return {
          bytes: Buffer.alloc(0),
          mime: metadata.mime,
          name: metadata.name,
          size,
          start: 0,
          end: -1,
          status: 416,
        };
      }
      const start = range?.start ?? 0;
      const end = range?.end ?? size - 1;
      return {
        bytes: readFileSync(file).subarray(start, end + 1),
        mime: metadata.mime,
        name: metadata.name,
        size,
        start,
        end,
        status: range ? 206 : 200,
      };
    },

    async deleteAsset(id) {
      const safe = safeAssetId(id);
      if (!safe) return false;
      return serial(async () => {
        const assets = readAssets();
        if (!assets[safe]) return false;
        delete assets[safe];
        writeAssets(assets);
        try {
          unlinkSync(join(assetsFolder, safe));
        } catch {
          /* already gone */
        }
        return true;
      });
    },

    async pruneAssets(keep) {
      const ids = new Set(
        [...(keep ?? [])].map(String).filter((id) => safeAssetId(id)),
      );
      return serial(async () => {
        prune(ids);
      });
    },

    async loadPreferences(scope) {
      const text = String(scope ?? "");
      if (!text || text.length > MAX_SCOPE_LENGTH) return null;
      const key = createHash("sha256").update(text).digest("hex");
      const stored = readJson(join(preferencesFolder, `${key}.json`), null);
      return stored?.value ?? null;
    },

    async savePreferences(scope, value) {
      const text = String(scope ?? "");
      if (!text || text.length > MAX_SCOPE_LENGTH)
        throw new Error("Invalid preference scope.");
      const key = createHash("sha256").update(text).digest("hex");
      return serial(async () => {
        writeJson(join(preferencesFolder, `${key}.json`), {
          version: VERSION,
          scope: text,
          value,
          updatedAt: now(),
        });
      });
    },

    async migrationState() {
      const stored = readJson(migrationFile, null);
      return Number(stored?.version) || 0;
    },

    async markMigrated(version = MIGRATION_VERSION) {
      const next = Math.max(Number(version) || 0, MIGRATION_VERSION);
      return serial(async () => {
        writeJson(migrationFile, { version: next, migratedAt: now() });
        return next;
      });
    },
  };
}

export const THEME_LIBRARY_VERSION = VERSION;
export const THEME_LIBRARY_MIGRATION_VERSION = MIGRATION_VERSION;
