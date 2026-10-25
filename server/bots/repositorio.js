// O que os bots leem e gravam. Só queries: as regras (token, escopo, prazo)
// moram no serviço. Postgres quando há URL, SQLite senão — igual ao resto.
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
  nome: linha.nome,
  exibicao: linha.exibicao ?? null,
  usuario: linha.usuario,
  intents: json(linha.intents, []),
  canaisTexto: json(linha.canais_texto, []),
  canaisVoz: json(linha.canais_voz, []),
  prefixo: linha.prefixo ?? null,
  webhookUrl: linha.webhook_url ?? null,
  webhookSegredoHash: linha.webhook_segredo_hash ?? null,
  tv: Number(linha.tv) || 0,
  criadoEm: Number(linha.criado_em) || 0,
  atualizadoEm: linha.atualizado_em === null ? null : Number(linha.atualizado_em),
  ultimoUsoEm: linha.ultimo_uso_em === null ? null : Number(linha.ultimo_uso_em),
  desativadoEm:
    linha.desativado_em === null ? null : Number(linha.desativado_em),
});

const paraLinha = (bot) => ({
  id: bot.id,
  nome: bot.nome,
  exibicao: bot.exibicao,
  usuario: bot.usuario,
  intents: JSON.stringify(bot.intents ?? []),
  canais_texto: JSON.stringify(bot.canaisTexto ?? []),
  canais_voz: JSON.stringify(bot.canaisVoz ?? []),
  prefixo: bot.prefixo ?? null,
  webhook_url: bot.webhookUrl ?? null,
  webhook_segredo_hash: bot.webhookSegredoHash ?? null,
  tv: Number(bot.tv) || 0,
  criado_em: bot.criadoEm,
  atualizado_em: bot.atualizadoEm ?? null,
  ultimo_uso_em: bot.ultimoUsoEm ?? null,
  desativado_em: bot.desativadoEm ?? null,
});

export function criarRepositorio(db) {
  const bots = () => db.selectFrom("bots").selectAll();
  const tokens = () => db.selectFrom("bots_tokens").selectAll();

  return {
    // ---- bots
    inserirBot: (bot) => db.insertInto("bots").values(paraLinha(bot)).execute(),

    async porId(id) {
      const linha = await bots().where("id", "=", String(id ?? "")).executeTakeFirst();
      return linha ? paraBot(linha) : null;
    },

    async porUsuario(usuario) {
      const linha = await bots()
        .where("usuario", "=", String(usuario ?? ""))
        .executeTakeFirst();
      return linha ? paraBot(linha) : null;
    },

    /** Todos, inclusive desativados: o painel precisa mostrá-los. */
    async listar() {
      const linhas = await bots().orderBy("criado_em", "asc").execute();
      return linhas.map(paraBot);
    },

    /** Bot dono deste segredo de webhook (só o hash fica no banco). */
    async porWebhook(hash) {
      const linha = await bots()
        .where("webhook_segredo_hash", "=", String(hash ?? ""))
        .executeTakeFirst();
      return linha ? paraBot(linha) : null;
    },

    /** Só os que podem atuar: o gateway e as menções usam esta. */
    async ativos() {
      const linhas = await bots()
        .where("desativado_em", "is", null)
        .orderBy("criado_em", "asc")
        .execute();
      return linhas.map(paraBot);
    },

    atualizarBot(id, campos) {
      const valores = {};
      if (campos.nome !== undefined) valores.nome = campos.nome;
      if (campos.exibicao !== undefined) valores.exibicao = campos.exibicao;
      if (campos.usuario !== undefined) valores.usuario = campos.usuario;
      if (campos.intents !== undefined)
        valores.intents = JSON.stringify(campos.intents ?? []);
      if (campos.canaisTexto !== undefined)
        valores.canais_texto = JSON.stringify(campos.canaisTexto ?? []);
      if (campos.canaisVoz !== undefined)
        valores.canais_voz = JSON.stringify(campos.canaisVoz ?? []);
      if (campos.prefixo !== undefined) valores.prefixo = campos.prefixo;
      if (campos.webhookUrl !== undefined)
        valores.webhook_url = campos.webhookUrl;
      if (campos.webhookSegredoHash !== undefined)
        valores.webhook_segredo_hash = campos.webhookSegredoHash;
      if (campos.tv !== undefined) valores.tv = Number(campos.tv) || 0;
      if (campos.atualizadoEm !== undefined)
        valores.atualizado_em = campos.atualizadoEm;
      if (campos.desativadoEm !== undefined)
        valores.desativado_em = campos.desativadoEm;
      return db
        .updateTable("bots")
        .set(valores)
        .where("id", "=", String(id))
        .execute();
    },

    tocarUso(id, em) {
      return db
        .updateTable("bots")
        .set({ ultimo_uso_em: em })
        .where("id", "=", String(id))
        .execute();
    },

    removerBot(id) {
      return db.deleteFrom("bots").where("id", "=", String(id)).execute();
    },

    // ---- tokens
    inserirToken: (token) =>
      db
        .insertInto("bots_tokens")
        .values({
          id: token.id,
          bot_id: token.botId,
          hash: token.hash,
          rotulo: token.rotulo ?? null,
          criado_em: token.criadoEm,
          ultimo_uso_em: null,
          revogado_em: null,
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
        rotulo: linha.rotulo ?? null,
        criadoEm: Number(linha.criado_em) || 0,
        ultimoUsoEm:
          linha.ultimo_uso_em === null ? null : Number(linha.ultimo_uso_em),
        revogadoEm:
          linha.revogado_em === null ? null : Number(linha.revogado_em),
      };
    },

    tocarUsoDoToken(id, em) {
      return db
        .updateTable("bots_tokens")
        .set({ ultimo_uso_em: em })
        .where("id", "=", String(id))
        .execute();
    },

    revogarTokensDoBot(botId, em) {
      return db
        .updateTable("bots_tokens")
        .set({ revogado_em: em })
        .where("bot_id", "=", String(botId))
        .where("revogado_em", "is", null)
        .execute();
    },

    removerTokensDoBot(botId) {
      return db
        .deleteFrom("bots_tokens")
        .where("bot_id", "=", String(botId))
        .execute();
    },
  };
}
