// Migrações dos bots, em tabelas próprias (prefixo `bots_`), separadas do chat e
// do painel. Mesma regra do resto: as publicadas não mudam; uma nova vai no fim.
import { migracaoEnglishSchema } from "./migration-english.js";

export const migracoes = {
  "001_bots": {
    async up(db) {
      await db.schema
        .createTable("bots")
        .addColumn("id", "text", (c) => c.primaryKey())
        .addColumn("nome", "text", (c) => c.notNull())
        .addColumn("exibicao", "text")
        // O login do bot: é o `@handle` das menções e não colide com conta nem
        // com nick (unicidade garantida aqui e checada no serviço).
        .addColumn("usuario", "text", (c) => c.notNull().unique())
        .addColumn("intents", "text", (c) => c.notNull().defaultTo("[]"))
        .addColumn("canais_texto", "text", (c) => c.notNull().defaultTo("[]"))
        .addColumn("canais_voz", "text", (c) => c.notNull().defaultTo("[]"))
        .addColumn("prefixo", "text")
        .addColumn("webhook_url", "text")
        .addColumn("webhook_segredo_hash", "text")
        // Sobe ao girar/revogar o token: invalida as sessões abertas.
        .addColumn("tv", "integer", (c) => c.notNull().defaultTo(0))
        .addColumn("criado_em", "bigint", (c) => c.notNull())
        .addColumn("atualizado_em", "bigint")
        .addColumn("ultimo_uso_em", "bigint")
        .addColumn("desativado_em", "bigint")
        .execute();
      await db.schema
        .createIndex("bots_por_usuario")
        .on("bots")
        .column("usuario")
        .execute();
    },
    async down(db) {
      await db.schema.dropTable("bots").execute();
    },
  },

  "002_tokens": {
    // O token em claro só existe na resposta que o gera; aqui fica o SHA-256.
    async up(db) {
      await db.schema
        .createTable("bots_tokens")
        .addColumn("id", "text", (c) => c.primaryKey())
        .addColumn("bot_id", "text", (c) => c.notNull())
        .addColumn("hash", "text", (c) => c.notNull().unique())
        .addColumn("rotulo", "text")
        .addColumn("criado_em", "bigint", (c) => c.notNull())
        .addColumn("ultimo_uso_em", "bigint")
        .addColumn("revogado_em", "bigint")
        .execute();
      await db.schema
        .createIndex("bots_tokens_por_bot")
        .on("bots_tokens")
        .column("bot_id")
        .execute();
    },
    async down(db) {
      await db.schema.dropTable("bots_tokens").execute();
    },
  },
};

migracoes["003_english_schema"] = migracaoEnglishSchema;
