// What bots read and write. Just queries: the rules (token, scope, deadline)
// live in the service. Postgres when there is URL, SQLite otherwise — same as the rest.
const json = (bruto, padrao) => {
  try {
    const valor = JSON.parse(bruto ?? "null");
    return valor ?? padrao;
  } catch {
    return padrao;
  }
};

const paraBot = (linha) => ({
  id: linha.id,
  nome: linha.name,
  exibicao: linha.display_name ?? null,
  usuario: linha.username,
  intents: json(linha.intents, []),
  canaisTexto: json(linha.text_channels, []),
  canaisVoz: json(linha.voice_channels, []),
  prefixo: linha.prefix ?? null,
  webhookUrl: linha.webhook_url ?? null,
  webhookSegredoHash: linha.webhook_secret_hash ?? null,
  tv: Number(linha.token_version) || 0,
  criadoEm: Number(linha.created_at) || 0,
  atualizadoEm: linha.updated_at === null ? null : Number(linha.updated_at),
  ultimoUsoEm: linha.last_used_at === null ? null : Number(linha.last_used_at),
  desativadoEm:
    linha.disabled_at === null ? null : Number(linha.disabled_at),
});

const paraLinha = (bot) => ({
  id: bot.id,
  name: bot.nome,
  display_name: bot.exibicao,
  username: bot.usuario,
  intents: JSON.stringify(bot.intents ?? []),
  text_channels: JSON.stringify(bot.canaisTexto ?? []),
  voice_channels: JSON.stringify(bot.canaisVoz ?? []),
  prefix: bot.prefixo ?? null,
  webhook_url: bot.webhookUrl ?? null,
  webhook_secret_hash: bot.webhookSegredoHash ?? null,
  token_version: Number(bot.tv) || 0,
  created_at: bot.criadoEm,
  updated_at: bot.atualizadoEm ?? null,
  last_used_at: bot.ultimoUsoEm ?? null,
  disabled_at: bot.desativadoEm ?? null,
});

export function criarRepositorio(db) {
  const bots = () => db.selectFrom("bots").selectAll();
  const tokens = () => db.selectFrom("bot_tokens").selectAll();

  return {
    // ---- bots
    inserirBot: (bot) => db.insertInto("bots").values(paraLinha(bot)).execute(),

    async porId(id) {
      const linha = await bots().where("id", "=", String(id ?? "")).executeTakeFirst();
      return linha ? paraBot(linha) : null;
    },

    async porUsuario(usuario) {
      const linha = await bots()
        .where("username", "=", String(usuario ?? ""))
        .executeTakeFirst();
      return linha ? paraBot(linha) : null;
    },

    /**
 * All, including disabled: the dashboard needs to show them.
 */
    async listar() {
      const linhas = await bots().orderBy("created_at", "asc").execute();
      return linhas.map(paraBot);
    },

    /**
 * Bot that owns this webhook secret (only the hash remains in the database).
 */
    async porWebhook(hash) {
      const linha = await bots()
        .where("webhook_secret_hash", "=", String(hash ?? ""))
        .executeTakeFirst();
      return linha ? paraBot(linha) : null;
    },

    /**
 * Only those who can act: the gateway and mentions use this one.
 */
    async ativos() {
      const linhas = await bots()
        .where("disabled_at", "is", null)
        .orderBy("created_at", "asc")
        .execute();
      return linhas.map(paraBot);
    },

    atualizarBot(id, campos) {
      const valores = {};
      if (campos.nome !== undefined) valores.name = campos.nome;
      if (campos.exibicao !== undefined)
        valores.display_name = campos.exibicao;
      if (campos.usuario !== undefined) valores.username = campos.usuario;
      if (campos.intents !== undefined)
        valores.intents = JSON.stringify(campos.intents ?? []);
      if (campos.canaisTexto !== undefined)
        valores.text_channels = JSON.stringify(campos.canaisTexto ?? []);
      if (campos.canaisVoz !== undefined)
        valores.voice_channels = JSON.stringify(campos.canaisVoz ?? []);
      if (campos.prefixo !== undefined) valores.prefix = campos.prefixo;
      if (campos.webhookUrl !== undefined)
        valores.webhook_url = campos.webhookUrl;
      if (campos.webhookSegredoHash !== undefined)
        valores.webhook_secret_hash = campos.webhookSegredoHash;
      if (campos.tv !== undefined)
        valores.token_version = Number(campos.tv) || 0;
      if (campos.atualizadoEm !== undefined)
        valores.updated_at = campos.atualizadoEm;
      if (campos.desativadoEm !== undefined)
        valores.disabled_at = campos.desativadoEm;
      return db
        .updateTable("bots")
        .set(valores)
        .where("id", "=", String(id))
        .execute();
    },

    tocarUso(id, em) {
      return db
        .updateTable("bots")
        .set({ last_used_at: em })
        .where("id", "=", String(id))
        .execute();
    },

    removerBot(id) {
      return db.deleteFrom("bots").where("id", "=", String(id)).execute();
    },

    // ---- tokens
    inserirToken: (token) =>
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

    async tokenPorHash(hash) {
      const linha = await tokens()
        .where("hash", "=", String(hash ?? ""))
        .executeTakeFirst();
      if (!linha) return null;
      return {
        id: linha.id,
        botId: linha.bot_id,
        hash: linha.hash,
        rotulo: linha.label ?? null,
        criadoEm: Number(linha.created_at) || 0,
        ultimoUsoEm:
          linha.last_used_at === null ? null : Number(linha.last_used_at),
        revogadoEm:
          linha.revoked_at === null ? null : Number(linha.revoked_at),
      };
    },

    tocarUsoDoToken(id, em) {
      return db
        .updateTable("bot_tokens")
        .set({ last_used_at: em })
        .where("id", "=", String(id))
        .execute();
    },

    revogarTokensDoBot(botId, em) {
      return db
        .updateTable("bot_tokens")
        .set({ revoked_at: em })
        .where("bot_id", "=", String(botId))
        .where("revoked_at", "is", null)
        .execute();
    },

    removerTokensDoBot(botId) {
      return db
        .deleteFrom("bot_tokens")
        .where("bot_id", "=", String(botId))
        .execute();
    },
  };
}
