// Per-account storage for visual apps. Values are JSON documents scoped by
// account, app id and key, so an app can resume user preferences/playlists on
// any device signed in to the same server.
import { isValidAppId } from "../../shared/apps.js";

export class AppStorageError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "AppStorageError";
    this.code = code;
  }
}

const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export function validStorageKey(value) {
  return KEY_PATTERN.test(String(value ?? ""));
}

export function createAppStorage({
  db,
  now = Date.now,
  maxValueBytes = 64 * 1024,
  maxEntries = 64,
} = {}) {
  if (!db) throw new Error("createAppStorage needs a db.");

  function validateId(value, label) {
    const id = String(value ?? "").trim();
    if (!isValidAppId(id))
      throw new AppStorageError("invalid", `${label} inválido.`);
    return id;
  }

  function validateKey(value) {
    const key = String(value ?? "").trim();
    if (!validStorageKey(key))
      throw new AppStorageError("invalid", "Chave de armazenamento inválida.");
    return key;
  }

  function validateValue(value) {
    let text;
    try {
      text = JSON.stringify(value);
    } catch {
      throw new AppStorageError("invalid", "Valor de armazenamento inválido.");
    }
    if (text === undefined)
      throw new AppStorageError("invalid", "Valor de armazenamento inválido.");
    if (Buffer.byteLength(text) > maxValueBytes)
      throw new AppStorageError("too-large", "O valor é grande demais.");
    return { value, text };
  }

  async function countFor(accountId, appId) {
    const row = await db
      .selectFrom("account_app_storage")
      .select((builder) => builder.fn.countAll().as("total"))
      .where("account_id", "=", accountId)
      .where("app_id", "=", appId)
      .executeTakeFirst();
    return Number(row?.total) || 0;
  }

  return {
    async get(accountId, appId, rawKey) {
      const account = String(accountId ?? "").trim();
      if (!account) return null;
      const app = validateId(appId, "Aplicativo");
      const key = validateKey(rawKey);
      const row = await db
        .selectFrom("account_app_storage")
        .select(["value", "updated_at"])
        .where("account_id", "=", account)
        .where("app_id", "=", app)
        .where("storage_key", "=", key)
        .executeTakeFirst();
      if (!row) return null;
      try {
        return { value: JSON.parse(row.value), updatedAt: Number(row.updated_at) || null };
      } catch {
        return null;
      }
    },

    async set(accountId, appId, rawKey, value) {
      const account = String(accountId ?? "").trim();
      if (!account)
        throw new AppStorageError("forbidden", "Entre com uma conta para usar o armazenamento.");
      const app = validateId(appId, "Aplicativo");
      const key = validateKey(rawKey);
      const { value: clean, text } = validateValue(value);
      const existing = await db
        .selectFrom("account_app_storage")
        .select("storage_key")
        .where("account_id", "=", account)
        .where("app_id", "=", app)
        .where("storage_key", "=", key)
        .executeTakeFirst();
      if (!existing && (await countFor(account, app)) >= maxEntries)
        throw new AppStorageError(
          "limit",
          "Limite de dados salvos pelo aplicativo atingido.",
        );
      const updatedAt = now();
      await db
        .insertInto("account_app_storage")
        .values({
          account_id: account,
          app_id: app,
          storage_key: key,
          value: text,
          updated_at: updatedAt,
        })
        .onConflict((oc) =>
          oc.columns(["account_id", "app_id", "storage_key"]).doUpdateSet({
            value: text,
            updated_at: updatedAt,
          }),
        )
        .execute();
      return { value: clean, updatedAt };
    },

    async remove(accountId, appId, rawKey) {
      const account = String(accountId ?? "").trim();
      if (!account) return false;
      const app = validateId(appId, "Aplicativo");
      const key = validateKey(rawKey);
      const result = await db
        .deleteFrom("account_app_storage")
        .where("account_id", "=", account)
        .where("app_id", "=", app)
        .where("storage_key", "=", key)
        .executeTakeFirst();
      return Number(result?.numDeletedRows) > 0;
    },
  };
}
