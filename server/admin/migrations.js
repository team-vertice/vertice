// Panel migrations, in its own tables and control (admin_*), separate from the
// chat. Same rule: those published do not change; a new one goes at the end.
import { englishLevelsMigration } from "./migration-english-levels.js";
import { englishSchemaMigration } from "./migration-english.js";

export const migrations = {
  "001_eventos_e_instaladores": {
    async up(db) {
      await db.schema
        .createTable("admin_eventos")
        .addColumn("id", "bigint", (c) => c.primaryKey())
        .addColumn("quando", "bigint", (c) => c.notNull())
        .addColumn("nivel", "text", (c) => c.notNull())
        .addColumn("origem", "text", (c) => c.notNull())
        .addColumn("mensagem", "text", (c) => c.notNull())
        // JSON in text; the same in both banks.
        .addColumn("dados", "text")
        .execute();
      await db.schema.createIndex("admin_eventos_por_quando").on("admin_eventos").column("quando").execute();
      await db.schema
        .createTable("admin_instaladores")
        // The id is that of the storage (disk or MinIO).
        .addColumn("id", "text", (c) => c.primaryKey())
        .addColumn("sistema", "text", (c) => c.notNull())
        .addColumn("rotulo", "text", (c) => c.notNull())
        .addColumn("versao", "text", (c) => c.notNull())
        .addColumn("nome", "text", (c) => c.notNull())
        .addColumn("tamanho", "bigint", (c) => c.notNull())
        .addColumn("sha256", "text", (c) => c.notNull())
        .addColumn("enviado_em", "bigint", (c) => c.notNull())
        .execute();
    },
    async down(db) {
      await db.schema.dropTable("admin_instaladores").execute();
      await db.schema.dropTable("admin_eventos").execute();
    },
  },
};

migrations["002_english_schema"] = englishSchemaMigration;

migrations["003_english_levels"] = englishLevelsMigration;

migrations["004_installer_sha512"] = {
  async up(db) {
    // electron-updater requires SHA-512; existing rows are backfilled lazily
    // when the update feed first asks for them.
    await db.schema
      .alterTable("admin_installers")
      .addColumn("sha512", "text")
      .execute();
  },
  async down(db) {
    await db.schema
      .alterTable("admin_installers")
      .dropColumn("sha512")
      .execute();
  },
};

migrations["005_network_bans"] = {
  async up(db) {
    await db.schema
      .createTable("admin_bans")
      .addColumn("ip", "text", (c) => c.primaryKey())
      .addColumn("reason", "text", (c) => c.notNull())
      .addColumn("kind", "text", (c) => c.notNull())
      .addColumn("created_at", "bigint", (c) => c.notNull())
      .addColumn("expires_at", "bigint")
      .addColumn("created_by", "text")
      .execute();
    await db.schema
      .createIndex("admin_bans_por_expira")
      .on("admin_bans")
      .column("expires_at")
      .execute();
  },
  async down(db) {
    await db.schema.dropTable("admin_bans").execute();
  },
};

migrations["006_tag_bans"] = {
  async up(db) {
    await db.schema
      .createTable("admin_tag_bans")
      .addColumn("tag", "text", (c) => c.primaryKey())
      .addColumn("reason", "text", (c) => c.notNull())
      .addColumn("kind", "text", (c) => c.notNull())
      .addColumn("created_at", "bigint", (c) => c.notNull())
      .addColumn("expires_at", "bigint")
      .addColumn("created_by", "text")
      .execute();
    await db.schema
      .createIndex("admin_tag_bans_por_expira")
      .on("admin_tag_bans")
      .column("expires_at")
      .execute();
  },
  async down(db) {
    await db.schema.dropTable("admin_tag_bans").execute();
  },
};

migrations["007_drop_installers"] = {
  async up(db) {
    // The server no longer hosts releases or a download catalogue: clients
    // read the public GitHub Releases feed directly.
    await db.schema.dropTable("admin_installers").ifExists().execute();
  },
  async down() {
    /* the obsolete catalogue is intentionally not recreated */
  },
};
