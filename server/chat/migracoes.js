// Migrações do chat, escritas com o construtor de schema do Kysely para valer
// igual em SQLite e Postgres. Uma nova vai no fim, com nome que ordene depois
// das anteriores; as já publicadas não mudam mais.
export const migracoes = {
  "001_mensagens": {
    async up(db) {
      await db.schema
        .createTable("mensagens")
        .addColumn("id", "text", (coluna) => coluna.primaryKey())
        .addColumn("sala", "text", (coluna) => coluna.notNull())
        .addColumn("autor", "text", (coluna) => coluna.notNull())
        // texto | arquivo | voz
        .addColumn("tipo", "text", (coluna) => coluna.notNull())
        .addColumn("texto", "text")
        // Carimbos em milissegundos desde a época, como Date.now().
        .addColumn("criada_em", "bigint", (coluna) => coluna.notNull())
        .addColumn("fixada_em", "bigint")
        .addColumn("fixada_por", "text")
        // Um item tem no máximo um anexo, então ele mora na própria linha.
        .addColumn("arquivo_id", "text", (coluna) => coluna.unique())
        .addColumn("arquivo_nome", "text")
        .addColumn("arquivo_mime", "text")
        .addColumn("arquivo_tamanho", "bigint")
        .execute();
      await db.schema
        .createIndex("mensagens_por_sala")
        .on("mensagens")
        .columns(["sala", "criada_em"])
        .execute();
    },
    async down(db) {
      await db.schema.dropTable("mensagens").execute();
    },
  },
};
