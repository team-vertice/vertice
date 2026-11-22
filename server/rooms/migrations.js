// Persistent rooms. They live in the same database as chat (SQLite or Postgres), in
// their own table with separate migration tracking (`salas_migrations`).
import { englishSchemaMigration } from "./migration-english.js";

export const migrations = {
  "001_salas": {
    async up(db) {
      await db.schema
        .createTable("salas")
        .addColumn("code", "text", (c) => c.primaryKey())
        .addColumn("nome", "text", (c) => c.notNull())
        .addColumn("descricao", "text", (c) => c.notNull().defaultTo(""))
        .addColumn("icone", "text", (c) => c.notNull().defaultTo("✦"))
        // Password never in plain text: salt + scrypt key, in base64.
        .addColumn("senha_sal", "text")
        .addColumn("senha_chave", "text")
        .addColumn("dono_conta_id", "text")
        // The three built-in rooms cannot be deleted.
        .addColumn("permanente", "integer", (c) => c.notNull().defaultTo(0))
        // Temporary = disappears when the last person leaves.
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
    // Room kind: "voz" (default, as it has always been) or "texto", where the
    // chat takes the center of the screen instead of the call.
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
    // Sidebar groups: a single row with the layout as JSON. It is
    // server-wide (everyone sees the same groups) and only Owner/Administrator edits it.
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
    // The room can inherit the exceptions of the group it is in (its own take precedence).
    async up(db) {
      await db.schema
        .alterTable("salas")
        .addColumn("herda_grupo", "integer", (c) => c.notNull().defaultTo(0))
        .execute();
    },
    async down(db) {
      await db.schema.alterTable("salas").dropColumn("herda_grupo").execute();
    },
  }
};

migrations["005_english_schema"] = englishSchemaMigration;

migrations["006_room_networks"] = {
    // VPN/LAN state per room. The secret is never stored: it lives only in
    // memory and is regenerated when the server starts (a restart drops every
    // call anyway).
    async up(db) {
      await db.schema
        .createTable("room_networks")
        .addColumn("room_code", "text", (c) => c.primaryKey())
        .addColumn("provider", "text", (c) => c.notNull().defaultTo("nuvia"))
        .addColumn("network_id", "text", (c) => c.notNull())
        .addColumn("capacity", "integer", (c) => c.notNull().defaultTo(8))
        .addColumn("enabled", "integer", (c) => c.notNull().defaultTo(0))
        .addColumn("created_at", "bigint", (c) => c.notNull())
        .addColumn("updated_at", "bigint", (c) => c.notNull())
        .execute();
    },
    async down(db) {
      await db.schema.dropTable("room_networks").execute();
    },
};
