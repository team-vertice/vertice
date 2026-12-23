// Private themes owned by an account. Metadata lives in the accounts database;
// media lives in the same storage used by avatars (disk or MinIO), under the
// `themes-user/` prefix configured by the server.
import { randomUUID } from "node:crypto";
import { FileTooLarge } from "../chat/storage.js";
import { sanitizeUpload } from "../uploads/sanitize.js";
import { ThemeError, SOUND_SLOTS } from "./store.js";
import {
  AUDIO_MIME,
  IMAGE_MIME,
  MAX_GIF_BYTES,
  MAX_IMAGE_BYTES,
  MAX_SOUND_BYTES,
  cleanAdvancedTheme,
} from "../../shared/theme.js";

function assetUrl(themeId, assetId) {
  return `/api/themes/account/${encodeURIComponent(themeId)}/asset/${encodeURIComponent(assetId)}`;
}

function cleanTheme(input = {}) {
  const background = input.background ?? { kind: "solid", color: "#101312" };
  let advanced;
  try {
    advanced = cleanAdvancedTheme(input.advanced);
  } catch {
    throw new ThemeError("invalid", "Invalid advanced theme.");
  }
  return {
    name: String(input.name ?? "Theme").trim().slice(0, 48) || "Theme",
    background,
    overlay: Math.max(0, Math.min(80, Number(input.overlay) || 0)),
    blur: Math.max(0, Math.min(24, Number(input.blur) || 0)),
    fit: input.fit === "contain" ? "contain" : "cover",
    position: String(input.position ?? "center").slice(0, 24),
    palette: input.palette ?? undefined,
    ...(advanced ? { advanced } : {}),
    soundPackId: input.soundPackId ?? null,
    soundOverrides: input.soundOverrides ?? {},
    published: false,
  };
}

function mapAdvancedAssets(theme, themeId) {
  const advanced = theme.advanced;
  if (!advanced?.assets) return advanced;
  return {
    ...advanced,
    assets: advanced.assets.map((asset, index) => {
      const stored = theme.assets?.[`advanced:${index}`];
      if (!stored) return asset;
      return {
        ...asset,
        id: stored.id,
        mime: stored.mime || asset.mime,
        size: Number(stored.size) || asset.size,
        url: assetUrl(themeId, stored.id),
      };
    }),
  };
}

function fromRow(row) {
  const theme = JSON.parse(row.json);
  const soundOverrides = {};
  for (const [slot, source] of Object.entries(theme.soundOverrides ?? {})) {
    if (source?.assetId)
      soundOverrides[slot] = {
        kind: "url",
        url: assetUrl(row.id, source.assetId),
        assetId: source.assetId,
      };
    else soundOverrides[slot] = source;
  }
  let background = theme.background;
  if (background?.kind === "media" && background.assetId) {
    background = {
      ...background,
      url: assetUrl(row.id, background.assetId),
    };
  }
  const advanced = mapAdvancedAssets(theme, row.id);
  return {
    ...theme,
    id: row.id,
    origin: "account",
    background,
    ...(advanced ? { advanced } : {}),
    soundOverrides,
    sync: {
      state: "synced",
      remoteId: row.id,
      version: Number(row.updated_at),
    },
  };
}

export function createAccountThemes({
  db,
  storage,
  maxThemes = 10,
  maxBytes = 50 * 1024 * 1024,
  now = Date.now,
}) {
  async function rows(accountId) {
    return db
      .selectFrom("account_themes")
      .selectAll()
      .where("account_id", "=", accountId)
      .orderBy("updated_at", "desc")
      .execute();
  }

  async function usedBytes(accountId) {
    const list = await rows(accountId);
    let total = 0;
    for (const row of list) {
      const theme = JSON.parse(row.json);
      for (const asset of Object.values(theme.assets ?? {}))
        total += Number(asset.size) || 0;
    }
    return total;
  }

  return {
    async list(accountId) {
      return (await rows(accountId)).map(fromRow);
    },

    async create(accountId, input = {}) {
      const existing = await rows(accountId);
      if (existing.length >= maxThemes)
        throw new ThemeError("limit", `At most ${maxThemes} themes per account.`);
      const id = String(input.id ?? randomUUID());
      const theme = cleanTheme(input);
      theme.assets = {};
      await db
        .insertInto("account_themes")
        .values({
          id,
          account_id: accountId,
          json: JSON.stringify(theme),
          updated_at: now(),
        })
        .execute();
      return fromRow({
        id,
        account_id: accountId,
        json: JSON.stringify(theme),
        updated_at: now(),
      });
    },

    async update(accountId, id, input = {}) {
      const row = await db
        .selectFrom("account_themes")
        .selectAll()
        .where("account_id", "=", accountId)
        .where("id", "=", id)
        .executeTakeFirst();
      if (!row) throw new ThemeError("not-found", "Theme not found.");
      const current = JSON.parse(row.json);
      const next = cleanTheme({ ...current, ...input });
      // A local edit sends `{kind:"media"}` without an asset id; keep the
      // remote asset until a new upload replaces it. The same for sounds.
      if (
        current.background?.kind === "media" &&
        next.background?.kind === "media" &&
        !next.background.assetId &&
        !next.background.url
      )
        next.background = current.background;
      next.soundOverrides = {
        ...(current.soundOverrides ?? {}),
        ...(next.soundOverrides ?? {}),
      };
      const theme = {
        ...current,
        ...next,
        assets: current.assets ?? {},
      };
      if (!next.advanced) delete theme.advanced;
      await db
        .updateTable("account_themes")
        .set({ json: JSON.stringify(theme), updated_at: now() })
        .where("account_id", "=", accountId)
        .where("id", "=", id)
        .execute();
      return fromRow({
        id,
        account_id: accountId,
        json: JSON.stringify(theme),
        updated_at: now(),
      });
    },

    async remove(accountId, id) {
      const row = await db
        .selectFrom("account_themes")
        .selectAll()
        .where("account_id", "=", accountId)
        .where("id", "=", id)
        .executeTakeFirst();
      if (!row) return false;
      const theme = JSON.parse(row.json);
      await db
        .deleteFrom("account_themes")
        .where("account_id", "=", accountId)
        .where("id", "=", id)
        .execute();
      await Promise.allSettled(
        Object.values(theme.assets ?? {}).map((asset) => storage.delete(asset.id)),
      );
      return true;
    },

    async saveAsset(
      accountId,
      id,
      { kind, slot, stream, mime, declaredSize },
    ) {
      const row = await db
        .selectFrom("account_themes")
        .selectAll()
        .where("account_id", "=", accountId)
        .where("id", "=", id)
        .executeTakeFirst();
      if (!row) throw new ThemeError("not-found", "Theme not found.");
      const cleanMime = String(mime ?? "").split(";")[0].trim().toLowerCase();
      let limit;
      if (kind === "background") {
        if (!IMAGE_MIME.has(cleanMime)) throw new ThemeError("invalid", "Unsupported image type.");
        limit = cleanMime === "image/gif" ? MAX_GIF_BYTES : MAX_IMAGE_BYTES;
      } else if (kind === "sound") {
        if (!SOUND_SLOTS.includes(slot)) throw new ThemeError("invalid", "Unknown sound slot.");
        if (!AUDIO_MIME.has(cleanMime)) throw new ThemeError("invalid", "Unsupported audio type.");
        limit = MAX_SOUND_BYTES;
      } else if (kind === "advanced") {
        const index = Number(slot);
        if (!Number.isInteger(index) || index < 0 || index >= 128)
          throw new ThemeError("invalid", "Invalid advanced asset index.");
        if (!IMAGE_MIME.has(cleanMime))
          throw new ThemeError("invalid", "Unsupported image type.");
        limit = cleanMime === "image/gif" ? MAX_GIF_BYTES : MAX_IMAGE_BYTES;
      } else {
        throw new ThemeError("invalid", "Unknown asset kind.");
      }
      const currentBytes = await usedBytes(accountId);
      if (currentBytes + Number(declaredSize || 0) > maxBytes && declaredSize)
        throw new ThemeError("quota", "Account theme storage is full.");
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
      const theme = JSON.parse(row.json);
      theme.assets ??= {};
      const key =
        kind === "background"
          ? "background"
          : kind === "sound"
            ? `sound:${slot}`
            : `advanced:${Number(slot)}`;
      theme.assets[key] = {
        id: saved.id,
        mime: cleanMime,
        size: saved.size,
      };
      if (kind === "background") {
        theme.background = {
          kind: "media",
          assetId: saved.id,
          mime: cleanMime,
        };
      } else if (kind === "sound") {
        theme.soundOverrides ??= {};
        theme.soundOverrides[slot] = { assetId: saved.id };
      } else {
        const index = Number(slot);
        const list = theme.advanced?.assets;
        if (Array.isArray(list) && list[index])
          list[index] = {
            ...list[index],
            id: saved.id,
            mime: cleanMime,
            size: saved.size,
          };
      }
      if (currentBytes + saved.size > maxBytes) {
        await storage.delete(saved.id).catch(() => undefined);
        throw new ThemeError("quota", "Account theme storage is full.");
      }
      await db
        .updateTable("account_themes")
        .set({ json: JSON.stringify(theme), updated_at: now() })
        .where("account_id", "=", accountId)
        .where("id", "=", id)
        .execute();
      return {
        id: saved.id,
        url: assetUrl(id, saved.id),
        mime: cleanMime,
        size: saved.size,
      };
    },

    async openAsset(accountId, id, assetId, range) {
      const row = await db
        .selectFrom("account_themes")
        .selectAll()
        .where("account_id", "=", accountId)
        .where("id", "=", id)
        .executeTakeFirst();
      if (!row) return null;
      const theme = JSON.parse(row.json);
      const asset = Object.values(theme.assets ?? {}).find(
        (entry) => entry.id === assetId,
      );
      if (!asset) return null;
      const opened = await storage.open(assetId, range);
      return { ...opened, mime: asset.mime };
    },
  };
}
