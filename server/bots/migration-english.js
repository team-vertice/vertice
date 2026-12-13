// Translates bot schema into English without losing data.

/**
 * `true` when the column exists. Fresh databases already create `prefix` (it
 * was born in English), while databases from before the translation have
 * `prefixo`; the migration has to work on both.
 */
async function hasColumn(db, table, column) {
  // Do not probe with SELECT: on Postgres a missing column aborts the
  // migration transaction, and the next statement fails with 25P02.
  const tables = await db.introspection.getTables();
  const found = tables.find((item) => item.name === table);
  return Boolean(found?.columns?.some((item) => item.name === column));
}

export const englishSchemaMigration = {
  async up(db) {
    await db.schema.dropIndex("bots_por_usuario").ifExists().execute();
    await db.schema.dropIndex("bots_tokens_por_bot").ifExists().execute();

    await db.schema.alterTable("bots").renameColumn("nome", "name").execute();
    await db.schema
      .alterTable("bots")
      .renameColumn("exibicao", "display_name")
      .execute();
    await db.schema
      .alterTable("bots")
      .renameColumn("usuario", "username")
      .execute();
    await db.schema
      .alterTable("bots")
      .renameColumn("canais_texto", "text_channels")
      .execute();
    await db.schema
      .alterTable("bots")
      .renameColumn("canais_voz", "voice_channels")
      .execute();
    if (await hasColumn(db, "bots", "prefixo"))
      await db.schema.alterTable("bots").renameColumn("prefixo", "prefix").execute();
    await db.schema
      .alterTable("bots")
      .renameColumn("webhook_segredo_hash", "webhook_secret_hash")
      .execute();
    await db.schema
      .alterTable("bots")
      .renameColumn("tv", "token_version")
      .execute();
    await db.schema
      .alterTable("bots")
      .renameColumn("criado_em", "created_at")
      .execute();
    await db.schema
      .alterTable("bots")
      .renameColumn("atualizado_em", "updated_at")
      .execute();
    await db.schema
      .alterTable("bots")
      .renameColumn("ultimo_uso_em", "last_used_at")
      .execute();
    await db.schema
      .alterTable("bots")
      .renameColumn("desativado_em", "disabled_at")
      .execute();

    await db.schema
      .alterTable("bots_tokens")
      .renameColumn("rotulo", "label")
      .execute();
    await db.schema
      .alterTable("bots_tokens")
      .renameColumn("criado_em", "created_at")
      .execute();
    await db.schema
      .alterTable("bots_tokens")
      .renameColumn("ultimo_uso_em", "last_used_at")
      .execute();
    await db.schema
      .alterTable("bots_tokens")
      .renameColumn("revogado_em", "revoked_at")
      .execute();
    await db.schema.alterTable("bots_tokens").renameTo("bot_tokens").execute();

    await db.schema
      .createIndex("bots_by_username")
      .on("bots")
      .column("username")
      .execute();
    await db.schema
      .createIndex("bot_tokens_by_bot")
      .on("bot_tokens")
      .column("bot_id")
      .execute();
  },

  async down(db) {
    await db.schema.dropIndex("bots_by_username").ifExists().execute();
    await db.schema.dropIndex("bot_tokens_by_bot").ifExists().execute();

    await db.schema.alterTable("bot_tokens").renameTo("bots_tokens").execute();
    const voltarToken = async (pairs) => {
      for (const [de, to] of pairs)
        await db.schema
          .alterTable("bots_tokens")
          .renameColumn(de, to)
          .execute();
    };
    await voltarToken([
      ["label", "rotulo"],
      ["created_at", "criado_em"],
      ["last_used_at", "ultimo_uso_em"],
      ["revoked_at", "revogado_em"],
    ]);

    const voltarBot = async (pairs) => {
      for (const [de, to] of pairs)
        await db.schema.alterTable("bots").renameColumn(de, to).execute();
    };
    await voltarBot([
      ["name", "nome"],
      ["display_name", "exibicao"],
      ["username", "usuario"],
      ["text_channels", "canais_texto"],
      ["voice_channels", "canais_voz"],
      ["prefix", "prefixo"],
      ["webhook_secret_hash", "webhook_segredo_hash"],
      ["token_version", "tv"],
      ["created_at", "criado_em"],
      ["updated_at", "atualizado_em"],
      ["last_used_at", "ultimo_uso_em"],
      ["disabled_at", "desativado_em"],
    ]);

    await db.schema
      .createIndex("bots_por_usuario")
      .on("bots")
      .column("usuario")
      .execute();
    await db.schema
      .createIndex("bots_tokens_por_bot")
      .on("bots_tokens")
      .column("bot_id")
      .execute();
  },
};
