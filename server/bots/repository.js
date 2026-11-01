// What bots read and write. Just queries: the rules (token, scope, deadline)
// live in the service. Postgres when there is URL, SQLite otherwise — same as the rest.
import { textChannels, voiceChannels } from "./contract.js";

const json = (raw, defaultValue) => {
  try {
    const value = JSON.parse(raw ?? "null");
    return value ?? defaultValue;
  } catch {
    return defaultValue;
  }
};

const toBot = (row) => ({
  id: row.id,
  nome: row.name,
  exibicao: row.display_name ?? null,
  usuario: row.username,
  avatar: row.avatar ?? null,
  avatarMime: row.avatar_mime ?? null,
  intents: json(row.intents, []),
  // Rows written before the English schema stored `prefixo` inside the JSON:
  // normalize on read so discovery and the gateway always see `prefix`.
  canaisTexto: textChannels(json(row.text_channels, [])),
  canaisVoz: voiceChannels(json(row.voice_channels, [])),
  prefix: row.prefix ?? null,
  webhookUrl: row.webhook_url ?? null,
  webhookSegredoHash: row.webhook_secret_hash ?? null,
  tv: Number(row.token_version) || 0,
  criadoEm: Number(row.created_at) || 0,
  atualizadoEm: row.updated_at === null ? null : Number(row.updated_at),
  ultimoUsoEm: row.last_used_at === null ? null : Number(row.last_used_at),
  desativadoEm:
    row.disabled_at === null ? null : Number(row.disabled_at),
});

const toRow = (bot) => ({
  id: bot.id,
  name: bot.nome,
  display_name: bot.exibicao,
  username: bot.usuario,
  avatar: bot.avatar ?? null,
  avatar_mime: bot.avatarMime ?? null,
  intents: JSON.stringify(bot.intents ?? []),
  text_channels: JSON.stringify(bot.canaisTexto ?? []),
  voice_channels: JSON.stringify(bot.canaisVoz ?? []),
  prefix: bot.prefix ?? null,
  webhook_url: bot.webhookUrl ?? null,
  webhook_secret_hash: bot.webhookSegredoHash ?? null,
  token_version: Number(bot.tv) || 0,
  created_at: bot.criadoEm,
  updated_at: bot.atualizadoEm ?? null,
  last_used_at: bot.ultimoUsoEm ?? null,
  disabled_at: bot.desativadoEm ?? null,
});

export function createRepository(db) {
  const bots = () => db.selectFrom("bots").selectAll();
  const tokens = () => db.selectFrom("bot_tokens").selectAll();

  return {
    // ---- bots
    insertBot: (bot) => db.insertInto("bots").values(toRow(bot)).execute(),

    async byId(id) {
      const row = await bots().where("id", "=", String(id ?? "")).executeTakeFirst();
      return row ? toBot(row) : null;
    },

    async byUsername(user) {
      const row = await bots()
        .where("username", "=", String(user ?? ""))
        .executeTakeFirst();
      return row ? toBot(row) : null;
    },

    /**
 * All, including disabled: the dashboard needs to show them.
 */
    async list() {
      const rows = await bots().orderBy("created_at", "asc").execute();
      return rows.map(toBot);
    },

    /**
 * Bot that owns this webhook secret (only the hash remains in the database).
 */
    async byWebhook(hash) {
      const row = await bots()
        .where("webhook_secret_hash", "=", String(hash ?? ""))
        .executeTakeFirst();
      return row ? toBot(row) : null;
    },

    /**
 * Only those who can act: the gateway and mentions use this one.
 */
    async active() {
      const rows = await bots()
        .where("disabled_at", "is", null)
        .orderBy("created_at", "asc")
        .execute();
      return rows.map(toBot);
    },

    updateBot(id, fields) {
      const values = {};
      if (fields.nome !== undefined) values.name = fields.nome;
      if (fields.exibicao !== undefined)
        values.display_name = fields.exibicao;
      if (fields.usuario !== undefined) values.username = fields.usuario;
      if (fields.avatar !== undefined) values.avatar = fields.avatar;
      if (fields.avatarMime !== undefined)
        values.avatar_mime = fields.avatarMime;
      if (fields.intents !== undefined)
        values.intents = JSON.stringify(fields.intents ?? []);
      if (fields.canaisTexto !== undefined)
        values.text_channels = JSON.stringify(fields.canaisTexto ?? []);
      if (fields.canaisVoz !== undefined)
        values.voice_channels = JSON.stringify(fields.canaisVoz ?? []);
      if (fields.prefix !== undefined) values.prefix = fields.prefix;
      if (fields.webhookUrl !== undefined)
        values.webhook_url = fields.webhookUrl;
      if (fields.webhookSegredoHash !== undefined)
        values.webhook_secret_hash = fields.webhookSegredoHash;
      if (fields.tv !== undefined)
        values.token_version = Number(fields.tv) || 0;
      if (fields.atualizadoEm !== undefined)
        values.updated_at = fields.atualizadoEm;
      if (fields.desativadoEm !== undefined)
        values.disabled_at = fields.desativadoEm;
      return db
        .updateTable("bots")
        .set(values)
        .where("id", "=", String(id))
        .execute();
    },

    touchUsage(id, at) {
      return db
        .updateTable("bots")
        .set({ last_used_at: at })
        .where("id", "=", String(id))
        .execute();
    },

    removeBot(id) {
      return db.deleteFrom("bots").where("id", "=", String(id)).execute();
    },

    // ---- tokens
    insertToken: (token) =>
      db
        .insertInto("bot_tokens")
        .values({
          id: token.id,
          bot_id: token.botId,
          hash: token.hash,
          label: token.rotulo ?? null,
          created_at: token.criadoEm,
          last_used_at: null,
          revoked_at: null,
        })
        .execute(),

    async tokenByHash(hash) {
      const row = await tokens()
        .where("hash", "=", String(hash ?? ""))
        .executeTakeFirst();
      if (!row) return null;
      return {
        id: row.id,
        botId: row.bot_id,
        hash: row.hash,
        rotulo: row.label ?? null,
        criadoEm: Number(row.created_at) || 0,
        ultimoUsoEm:
          row.last_used_at === null ? null : Number(row.last_used_at),
        revogadoEm:
          row.revoked_at === null ? null : Number(row.revoked_at),
      };
    },

    touchTokenUsage(id, at) {
      return db
        .updateTable("bot_tokens")
        .set({ last_used_at: at })
        .where("id", "=", String(id))
        .execute();
    },

    revokeBotTokens(botId, at) {
      return db
        .updateTable("bot_tokens")
        .set({ revoked_at: at })
        .where("bot_id", "=", String(botId))
        .where("revoked_at", "is", null)
        .execute();
    },

    removeBotTokens(botId) {
      return db
        .deleteFrom("bot_tokens")
        .where("bot_id", "=", String(botId))
        .execute();
    },
  };
}
