// Bot migrations, in their own tables (prefix `bots_`), separate from the chat and
// of the panel. Same rule as the rest: those published do not change; a new one goes at the end.
import { englishSchemaMigration } from "./migration-english.js";

export const migrations = {
  "001_bots": {
    async up(db) {
      await db.schema
        .createTable("bots")
        .addColumn("id", "text", (c) => c.primaryKey())
        .addColumn("nome", "text", (c) => c.notNull())
        .addColumn("exibicao", "text")
        // The bot login: is the `@handle` of mentions and does not collide with any account or
        // with nickname (uniqueness guaranteed here and checked on the service).
        .addColumn("usuario", "text", (c) => c.notNull().unique())
        .addColumn("intents", "text", (c) => c.notNull().defaultTo("[]"))
        .addColumn("canais_texto", "text", (c) => c.notNull().defaultTo("[]"))
        .addColumn("canais_voz", "text", (c) => c.notNull().defaultTo("[]"))
        .addColumn("prefix", "text")
        .addColumn("webhook_url", "text")
        .addColumn("webhook_segredo_hash", "text")
        // Goes up when rotating/revoking the token: invalidates open sessions.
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
    // The clear token only exists in the response that generates it; here is SHA-256.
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

migrations["003_english_schema"] = englishSchemaMigration;

migrations["004_avatar"] = {
  async up(db) {
    await db.schema.alterTable("bots").addColumn("avatar", "text").execute();
    await db.schema.alterTable("bots").addColumn("avatar_mime", "text").execute();
  },
  async down(db) {
    await db.schema.dropColumn("avatar_mime").execute();
    await db.schema.dropColumn("avatar").execute();
  },
};
