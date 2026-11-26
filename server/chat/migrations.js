// Chat migrations, written with the Kysely schema builder for real same in SQLite and
// Postgres. A new one goes at the end, with a name that orders later of the previous ones;
// those already published no longer change.
import { englishSchemaMigration } from "./migration-english.js";

export const migrations = {
  "001_mensagens": {
    async up(db) {
      await db.schema
        .createTable("mensagens")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn("sala", "text", (column) => column.notNull())
        .addColumn("autor", "text", (column) => column.notNull())
        // text | file | voice
        .addColumn("tipo", "text", (column) => column.notNull())
        .addColumn("texto", "text")
        // Stamps in milliseconds since epoch, such as Date.now().
        .addColumn("criada_em", "bigint", (column) => column.notNull())
        .addColumn("fixada_em", "bigint")
        .addColumn("fixada_por", "text")
        // An item has at most one attachment, so it lives on its own line.
        .addColumn("arquivo_id", "text", (column) => column.unique())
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
  "002_previa_de_link": {
    // Preview of the first link (title, description, image), such as JSON. Searched once,
    // after the message goes out; empty until then or if there is none.
    async up(db) {
      await db.schema.alterTable("mensagens").addColumn("previa", "text").execute();
    },
    async down(db) {
      await db.schema.alterTable("mensagens").dropColumn("previa").execute();
    },
  },
  "003_lapide_de_exclusao": {
    // Exclusion is logical: author, time and tombstone remain in the history, but text,
    // preview, attachment and fixation disappear. The tombstone does not expire.
    async up(db) {
      await db.schema.alterTable("mensagens").addColumn("excluida_em", "bigint").execute();
    },
    async down(db) {
      await db.schema.alterTable("mensagens").dropColumn("excluida_em").execute();
    },
  },
  "004_autor_conta": {
    // The display name changes, the author does not: saving the account next to the name is
    // the which keeps "only those who sent it deletes" in effect after a new nickname.
    async up(db) {
      await db.schema.alterTable("mensagens").addColumn("autor_conta", "text").execute();
      await db.schema
        .createIndex("mensagens_por_autor")
        .on("mensagens")
        .column("autor_conta")
        .execute();
    },
    async down(db) {
      await db.schema.dropIndex("mensagens_por_autor").execute();
      await db.schema.alterTable("mensagens").dropColumn("autor_conta").execute();
    },
  },
  "005_autor_bot": {
    // Bot message: the client shows the flag next to the name, and the history you need it
    // too. It is recorded (and not deducted on the spot) because the bot it can be deleted
    // later and the message remains from a bot.
    async up(db) {
      await db.schema
        .alterTable("mensagens")
        .addColumn("autor_bot", "integer", (c) => c.notNull().defaultTo(0))
        .execute();
    },
    async down(db) {
      await db.schema.alterTable("mensagens").dropColumn("autor_bot").execute();
    },
  },
};

migrations["006_english_schema"] = englishSchemaMigration;
