// Salas persistentes. Ficam no mesmo banco do chat (SQLite ou Postgres), em
// tabela própria e com controle de migração separado (`salas_migracoes`).
export const migracoes = {
  "001_salas": {
    async up(db) {
      await db.schema
        .createTable("salas")
        .addColumn("code", "text", (c) => c.primaryKey())
        .addColumn("nome", "text", (c) => c.notNull())
        .addColumn("descricao", "text", (c) => c.notNull().defaultTo(""))
        .addColumn("icone", "text", (c) => c.notNull().defaultTo("✦"))
        // Senha nunca em texto: sal + chave do scrypt, em base64.
        .addColumn("senha_sal", "text")
        .addColumn("senha_chave", "text")
        .addColumn("dono_conta_id", "text")
        // As três salas de sempre não podem ser apagadas.
        .addColumn("permanente", "integer", (c) => c.notNull().defaultTo(0))
        // Temporária = some quando a última pessoa sai.
        .addColumn("temporaria", "integer", (c) => c.notNull().defaultTo(0))
        .addColumn("permissoes", "text", (c) => c.notNull().defaultTo("{}"))
        .addColumn("criada_em", "bigint", (c) => c.notNull())
        .execute();
      await db.schema
        .createIndex("salas_por_criacao")
        .on("salas")
        .column("criada_em")
        .execute();
    },
    async down(db) {
      await db.schema.dropTable("salas").execute();
    },
  },
};
