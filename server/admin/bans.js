// IP and tag bans/timeouts. The list lives in the admin database so it survives
// restarts; the in-memory copies are what the connection path reads.
//
// Two independent targets:
// - `admin_bans` is keyed by IP and checked before HTTP/WebSocket.
// - `admin_tag_bans` is keyed by login (or guest name) and checked when an identity is
//   resolved — it follows the account to any IP.
import { isIP } from "node:net";

export class BanError extends Error {
  constructor(message, code = "invalido") {
    super(message);
    this.codigo = code;
  }
}

/** Accepts IPv4/IPv6, including a bracketed IPv6 address with a zone. */
export function normalizeIp(raw) {
  let value = String(raw ?? "").trim();
  if (value.startsWith("[") && value.includes("]"))
    value = value.slice(1, value.indexOf("]"));
  const zone = value.indexOf("%");
  if (zone >= 0) value = value.slice(0, zone);
  // An IPv4 connection over a dual-stack socket arrives as `::ffff:127.0.0.1`; without
  // folding it, a ban on the IPv4 would never match the real connection.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(value);
  if (mapped) value = mapped[1];
  return isIP(value) ? value : null;
}

/** Login/guest name without `@`, lower-case; display names keep their spaces. */
export function normalizeTag(raw) {
  let value = String(raw ?? "").trim();
  if (value.startsWith("@")) value = value.slice(1);
  value = value.replace(/[\u0000-\u001f\u007f]/g, "").trim().toLowerCase();
  if (value.length < 2 || value.length > 64) return null;
  return value;
}

const fromIpRow = (row) => ({
  alvoTipo: "ip",
  ip: row.ip,
  motivo: row.reason ?? "",
  tipo: row.kind === "timeout" ? "timeout" : "ban",
  criadoEm: Number(row.created_at),
  expiraEm: row.expires_at === null ? null : Number(row.expires_at),
  criadoPor: row.created_by ?? "admin",
});

const fromTagRow = (row) => ({
  alvoTipo: "tag",
  tag: row.tag,
  motivo: row.reason ?? "",
  tipo: row.kind === "timeout" ? "timeout" : "ban",
  criadoEm: Number(row.created_at),
  expiraEm: row.expires_at === null ? null : Number(row.expires_at),
  criadoPor: row.created_by ?? "admin",
});

const toRow = (entry, key, table) => ({
  [key]: table,
  reason: entry.motivo,
  kind: entry.tipo,
  created_at: entry.criadoEm,
  expires_at: entry.expiraEm,
  created_by: entry.criadoPor,
});

/**
 * @param {{ database?: object|null, now?: () => number }} options
 */
export function createBans({ database = null, now = Date.now } = {}) {
  const ipMemory = new Map();
  const tagMemory = new Map();
  let queue = Promise.resolve();
  const serial = (task) => {
    const result = queue.then(task, task);
    queue = result.catch(() => {});
    return result;
  };

  const expired = (entry) => entry.expiraEm !== null && entry.expiraEm <= now();

  async function prune() {
    const goneIps = [...ipMemory.values()].filter(expired).map((entry) => entry.ip);
    const goneTags = [...tagMemory.values()].filter(expired).map((entry) => entry.tag);
    for (const ip of goneIps) ipMemory.delete(ip);
    for (const tag of goneTags) tagMemory.delete(tag);
    if (!database) return;
    if (goneIps.length)
      await database
        .deleteFrom("admin_bans")
        .where("ip", "in", goneIps)
        .execute()
        .catch(() => undefined);
    if (goneTags.length)
      await database
        .deleteFrom("admin_tag_bans")
        .where("tag", "in", goneTags)
        .execute()
        .catch(() => undefined);
  }

  async function load() {
    if (!database) return;
    const [ips, tags] = await Promise.all([
      database.selectFrom("admin_bans").selectAll().execute(),
      database.selectFrom("admin_tag_bans").selectAll().execute(),
    ]);
    ipMemory.clear();
    tagMemory.clear();
    for (const row of ips) ipMemory.set(row.ip, fromIpRow(row));
    for (const row of tags) tagMemory.set(row.tag, fromTagRow(row));
    await prune();
  }

  async function list() {
    await prune();
    return [...ipMemory.values(), ...tagMemory.values()].sort((a, b) => {
      if (a.expiraEm === null && b.expiraEm !== null) return -1;
      if (a.expiraEm !== null && b.expiraEm === null) return 1;
      return b.criadoEm - a.criadoEm;
    });
  }

  async function activeIp(rawIp) {
    const ip = normalizeIp(rawIp);
    if (!ip) return null;
    const entry = ipMemory.get(ip);
    if (!entry) return null;
    if (!expired(entry)) return entry;
    ipMemory.delete(ip);
    if (database)
      await database.deleteFrom("admin_bans").where("ip", "=", ip).execute().catch(() => undefined);
    return null;
  }

  async function activeTag(rawTag) {
    const tag = normalizeTag(rawTag);
    if (!tag) return null;
    const entry = tagMemory.get(tag);
    if (!entry) return null;
    if (!expired(entry)) return entry;
    tagMemory.delete(tag);
    if (database)
      await database
        .deleteFrom("admin_tag_bans")
        .where("tag", "=", tag)
        .execute()
        .catch(() => undefined);
    return null;
  }

  async function set({
    ip: rawIp,
    tag: rawTag,
    motivo,
    tipo = "ban",
    expiraEm = null,
    criadoPor = "admin",
  }) {
    const ip = rawIp === undefined || rawIp === null ? null : normalizeIp(rawIp);
    const tag = rawTag === undefined || rawTag === null ? null : normalizeTag(rawTag);
    if (rawIp !== undefined && rawIp !== null && !ip) throw new BanError("IP inválido.");
    if (rawTag !== undefined && rawTag !== null && !tag) throw new BanError("Tag inválida.");
    if (!ip && !tag) throw new BanError("Informe um IP ou uma tag.");
    if (ip && tag) throw new BanError("Escolha IP ou tag, não os dois.");
    const kind = tipo === "timeout" ? "timeout" : "ban";
    const reason = String(motivo ?? "").trim().slice(0, 200);
    const expires = kind === "timeout" ? Number(expiraEm) : null;
    if (kind === "timeout" && (!Number.isFinite(expires) || expires <= now()))
      throw new BanError("O timeout precisa de uma duração futura.");
    const entry = {
      alvoTipo: ip ? "ip" : "tag",
      ...(ip ? { ip } : { tag }),
      motivo: reason || (kind === "timeout" ? "Timeout" : "Banido"),
      tipo: kind,
      criadoEm: now(),
      expiraEm: expires,
      criadoPor: String(criadoPor ?? "admin").slice(0, 40),
    };
    return serial(async () => {
      if (database) {
        if (ip) {
          await database.deleteFrom("admin_bans").where("ip", "=", ip).execute();
          await database.insertInto("admin_bans").values(toRow(entry, "ip", ip)).execute();
        } else {
          await database
            .deleteFrom("admin_tag_bans")
            .where("tag", "=", tag)
            .execute();
          await database
            .insertInto("admin_tag_bans")
            .values(toRow(entry, "tag", tag))
            .execute();
        }
      }
      if (ip) ipMemory.set(ip, entry);
      else tagMemory.set(tag, entry);
      return entry;
    });
  }

  async function removeIp(rawIp) {
    const ip = normalizeIp(rawIp);
    if (!ip) throw new BanError("IP inválido.");
    return serial(async () => {
      const existed = ipMemory.delete(ip);
      if (database)
        await database.deleteFrom("admin_bans").where("ip", "=", ip).execute();
      return existed;
    });
  }

  async function removeTag(rawTag) {
    const tag = normalizeTag(rawTag);
    if (!tag) throw new BanError("Tag inválida.");
    return serial(async () => {
      const existed = tagMemory.delete(tag);
      if (database)
        await database.deleteFrom("admin_tag_bans").where("tag", "=", tag).execute();
      return existed;
    });
  }

  /** Compatibility: a plain string means IP. */
  async function remove(alvo) {
    if (alvo && typeof alvo === "object") {
      if (alvo.tag !== undefined) return removeTag(alvo.tag);
      return removeIp(alvo.ip);
    }
    return removeIp(alvo);
  }

  return {
    load,
    list,
    active: activeIp,
    activeIp,
    activeTag,
    set,
    remove,
    removeIp,
    removeTag,
    prune,
  };
}
