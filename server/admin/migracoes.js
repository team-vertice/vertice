// Migrações do painel, em tabelas e controle próprios (admin_*), separadas do
// chat. Mesma regra: as publicadas não mudam; uma nova vai no fim.
import { migracaoEnglishLevels } from "./migration-english-levels.js";
import { migracaoEnglishSchema } from "./migration-english.js";

export const migracoes = {
  "001_eventos_e_instaladores": {
    async up(db) {
      await db.schema
        .createTable("admin_eventos")
        .addColumn("id", "bigint", (c) => c.primaryKey())
        .addColumn("quando", "bigint", (c) => c.notNull())
        .addColumn("nivel", "text", (c) => c.notNull())
        .addColumn("origem", "text", (c) => c.notNull())
        .addColumn("mensagem", "text", (c) => c.notNull())
        // JSON em texto; igual nos dois bancos.
        .addColumn("dados", "text")
        .execute();
      await db.schema.createIndex("admin_eventos_por_quando").on("admin_eventos").column("quando").execute();
      await db.schema
        .createTable("admin_instaladores")
        // O id é o do armazenamento (disco ou MinIO).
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

migracoes["002_english_schema"] = migracaoEnglishSchema;

migracoes["003_english_levels"] = migracaoEnglishLevels;
