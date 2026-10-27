// Salas persistentes. Ficam no mesmo banco do chat (SQLite ou Postgres), em
// tabela própria e com controle de migração separado (`salas_migracoes`).
import { migracaoEnglishSchema } from "./migration-english.js";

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

  "002_salas_tipo": {
    // Variação da sala: "voz" (padrão, como sempre foi) ou "texto", em que o
    // chat ocupa o centro da tela no lugar da chamada.
    async up(db) {
      await db.schema
        .alterTable("salas")
        .addColumn("tipo", "text", (c) => c.notNull().defaultTo("voz"))
        .execute();
    },
    async down(db) {
      await db.schema.alterTable("salas").dropColumn("tipo").execute();
    },
  },
  "003_grupos": {
    // Grupos da barra lateral: uma linha só, com o layout em JSON. É do
    // servidor (todo mundo vê os mesmos grupos) e só Dono/Administrador edita.
    async up(db) {
      await db.schema
        .createTable("salas_grupos")
        .addColumn("chave", "text", (c) => c.primaryKey())
        .addColumn("valor", "text", (c) => c.notNull())
        .execute();
    },
    async down(db) {
      await db.schema.dropTable("salas_grupos").execute();
    },
  },
  "004_salas_herda_grupo": {
    // A sala pode herdar as exceções do grupo em que está (as próprias vencem).
    async up(db) {
      await db.schema
        .alterTable("salas")
        .addColumn("herda_grupo", "integer", (c) => c.notNull().defaultTo(0))
        .execute();
    },
    async down(db) {
      await db.schema.alterTable("salas").dropColumn("herda_grupo").execute();
    },
  },
};

migracoes["005_english_schema"] = migracaoEnglishSchema;
