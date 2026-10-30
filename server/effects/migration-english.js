// Translates the effects schema to English without losing data.
export const englishSchemaMigration = {
  async up(db) {
    await db.schema
      .alterTable("efeitos")
      .renameColumn("texto", "text")
      .execute();
    await db.schema
      .alterTable("efeitos")
      .renameColumn("icone", "icon")
      .execute();
    await db.schema
      .alterTable("efeitos")
      .renameColumn("autor", "author")
      .execute();
    await db.schema
      .alterTable("efeitos")
      .renameColumn("criado_em", "created_at")
      .execute();
    await db.schema
      .alterTable("efeitos")
      .renameColumn("arquivo_id", "file_id")
      .execute();
    await db.schema.alterTable("efeitos").renameTo("effects").execute();
  },

  async down(db) {
    await db.schema.alterTable("effects").renameTo("efeitos").execute();
    const revert = async (pares) => {
      for (const [de, para] of pares)
        await db.schema
          .alterTable("efeitos")
          .renameColumn(de, para)
          .execute();
    };
    await revert([
      ["text", "texto"],
      ["icon", "icone"],
      ["author", "autor"],
      ["created_at", "criado_em"],
      ["file_id", "arquivo_id"],
    ]);
  },
};
