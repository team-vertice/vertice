// Room persistence in the same database as chat. The server stores here what
// used to exist only in memory: name, password (hash), owner, permissions, and whether the
// room is permanent or temporary.
import { join } from "node:path";
import { openDatabase } from "../chat/database.js";
import { migrations } from "./migrations.js";

/** Database row → object the server uses in memory. */
export function toRoom(row) {
  let permissions = {};
  try {
    permissions = JSON.parse(row.permissions ?? "{}");
  } catch {
    permissions = {};
  }
  return {
    code: row.code,
    name: row.name,
    description: row.description ?? "",
    icon: row.icon ?? "✦",
    tipo: row.kind === "text" ? "texto" : "voz",
    senha:
      row.password_salt && row.password_hash
        ? {
            sal: Buffer.from(row.password_salt, "base64"),
            chave: Buffer.from(row.password_hash, "base64"),
          }
        : null,
    owner: row.owner_account_id ?? null,
    permanente: Boolean(row.permanent),
    temporaria: Boolean(row.temporary),
    permissoes: permissions,
    herdaGrupo: Boolean(row.inherits_group),
    criadaEm: Number(row.created_at) || 0,
  };
}

/** In-memory object → database row. */
export function toRow(room, now = Date.now()) {
  return {
    code: room.code,
    name: room.name,
    description: room.description ?? "",
    icon: room.icon ?? "✦",
    kind: room.tipo === "texto" ? "text" : "voice",
    password_salt: room.senha
      ? Buffer.from(room.senha.sal).toString("base64")
      : null,
    password_hash: room.senha
      ? Buffer.from(room.senha.chave).toString("base64")
      : null,
    owner_account_id: room.owner ?? null,
    permanent: room.permanente ? 1 : 0,
    temporary: room.temporaria ? 1 : 0,
    permissions: JSON.stringify(room.permissoes ?? {}),
    inherits_group: room.herdaGrupo ? 1 : 0,
    created_at: room.criadaEm ?? now,
  };
}

/**
 * @param {object} options
 * @param {string} [options.databaseUrl] Postgres; without it, SQLite
 * @param {string} options.dataDir       SQLite folder
 * @param {string} [options.databaseFile]
 */
export async function createRoomPersistence({
  databaseUrl,
  dataDir,
  databaseFile = join(dataDir, "salas.sqlite"),
}) {
  const db = await openDatabase({
    url: databaseUrl,
    file: databaseFile,
    migrations,
    prefix: "salas",
  });

  return {
    async list() {
      const rows = await db
        .selectFrom("rooms")
        .selectAll()
        .orderBy("created_at", "asc")
        .execute();
      return rows.map(toRoom);
    },

    async save(room) {
      await db.insertInto("rooms").values(toRow(room)).execute();
    },

    /** Only the given fields; the rest of the row stays as it is. */
    async update(code, fields) {
      const row = {};
      if (fields.name !== undefined) row.name = fields.name;
      if (fields.description !== undefined) row.description = fields.description;
      if (fields.icon !== undefined) row.icon = fields.icon;
      if (fields.tipo !== undefined)
        row.kind = fields.tipo === "texto" ? "text" : "voice";
      if (fields.owner !== undefined) row.owner_account_id = fields.owner;
      if (fields.permanente !== undefined)
        row.permanent = fields.permanente ? 1 : 0;
      if (fields.temporaria !== undefined)
        row.temporary = fields.temporaria ? 1 : 0;
      if (fields.permissoes !== undefined)
        row.permissions = JSON.stringify(fields.permissoes ?? {});
      if (fields.herdaGrupo !== undefined)
        row.inherits_group = fields.herdaGrupo ? 1 : 0;
      if (fields.senha !== undefined)
        row.password_salt = fields.senha
          ? Buffer.from(fields.senha.sal).toString("base64")
          : null;
      if (fields.senha !== undefined)
        row.password_hash = fields.senha
          ? Buffer.from(fields.senha.chave).toString("base64")
          : null;
      if (Object.keys(row).length > 0)
        await db
          .updateTable("rooms")
          .set(row)
          .where("code", "=", code)
          .execute();
    },

    async delete(code) {
      await db.deleteFrom("rooms").where("code", "=", code).execute();
    },

    /** VPN/LAN state per room. The secret is not persisted. */
    async listNetworks() {
      const rows = await db
        .selectFrom("room_networks")
        .selectAll()
        .execute();
      return rows.map((row) => ({
        roomCode: row.room_code,
        provider: row.provider,
        networkId: row.network_id,
        capacity: Number(row.capacity) || 0,
        enabled: Boolean(row.enabled),
        createdAt: Number(row.created_at) || 0,
        updatedAt: Number(row.updated_at) || 0,
      }));
    },

    async saveNetwork(network) {
      const row = {
        room_code: network.roomCode,
        provider: network.provider,
        network_id: network.networkId,
        capacity: network.capacity,
        enabled: network.enabled ? 1 : 0,
        created_at: network.createdAt ?? Date.now(),
        updated_at: network.updatedAt ?? Date.now(),
      };
      await db
        .insertInto("room_networks")
        .values(row)
        .onConflict((oc) => oc.column("room_code").doUpdateSet(row))
        .execute();
    },

    async deleteNetwork(roomCode) {
      await db
        .deleteFrom("room_networks")
        .where("room_code", "=", roomCode)
        .execute();
    },

    /** Group layout (JSON) — a single row, key "layout". */
    async readGroups() {
      const row = await db
        .selectFrom("room_groups")
        .select("value")
        .where("key", "=", "layout")
        .executeTakeFirst();
      return row?.value ?? null;
    },

    async saveGroups(value) {
      await db
        .insertInto("room_groups")
        .values({ key: "layout", value: value })
        .onConflict((oc) => oc.column("key").doUpdateSet({ value: value }))
        .execute();
    },

    close: () => db.destroy(),
  };
}
