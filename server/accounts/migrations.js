// Migrations of accounts, roles and sessions. Same schema builder as chat, so they are valid
// in SQLite and Postgres. A new migration ends; published mode ones no longer change.
import { ADMIN_ROLE, MEMBER_ROLE, MODERATOR_ROLE } from "./roles.js";
import { migracaoEnglishSchema } from "./migration-english.js";

export const migrations = {
  "001_contas": {
    async up(db) {
      await db.schema
        .createTable("contas")
        .addColumn("id", "text", (c) => c.primaryKey())
        .addColumn("usuario", "text", (c) => c.notNull().unique())
        // Google-only account does not have a password: both columns are null.
        .addColumn("sal", "text")
        .addColumn("hash", "text")
        .addColumn("email", "text")
        .addColumn("criada_em", "bigint", (c) => c.notNull())
        .addColumn("dono_em", "bigint")
        .addColumn("desativada_em", "bigint")
        // Token version: goes up when the password changes or all sessions go down.
        .addColumn("tv", "integer", (c) => c.notNull().defaultTo(0))
        .execute();
      await db.schema
        .createIndex("contas_por_usuario")
        .on("contas")
        .column("usuario")
        .execute();
    },
    async down(db) {
      await db.schema.dropTable("contas").execute();
    },
  },

  "002_identidades": {
    // An account can have several identities (currently only Google). The pair
    // provider+subject is what prevents two accounts from having the same social login.
    async up(db) {
      await db.schema
        .createTable("contas_identidades")
        .addColumn("provedor", "text", (c) => c.notNull())
        .addColumn("sujeito", "text", (c) => c.notNull())
        .addColumn("conta_id", "text", (c) => c.notNull())
        .addColumn("email", "text")
        .addColumn("nome", "text")
        .addColumn("criada_em", "bigint", (c) => c.notNull())
        .addPrimaryKeyConstraint("contas_identidades_pk", [
          "provedor",
          "sujeito",
        ])
        .execute();
      await db.schema
        .createIndex("contas_identidades_por_conta")
        .on("contas_identidades")
        .column("conta_id")
        .execute();
    },
    async down(db) {
      await db.schema.dropTable("contas_identidades").execute();
    },
  },

  "003_sessoes": {
    async up(db) {
      await db.schema
        .createTable("contas_sessoes")
        .addColumn("sid", "text", (c) => c.primaryKey())
        // Null in guest, which is not an account.
        .addColumn("conta_id", "text")
        // "account" | "guest"
        .addColumn("papel", "text", (c) => c.notNull())
        // Opaque refresh: only SHA-256 in the database. Null in guest.
        .addColumn("refresh_hash", "text")
        // Previous hash, to detect reuse of already rotated refresh.
        .addColumn("anterior_hash", "text")
        .addColumn("geracao", "integer", (c) => c.notNull().defaultTo(0))
        .addColumn("criada_em", "bigint", (c) => c.notNull())
        .addColumn("expira_em", "bigint", (c) => c.notNull())
        .addColumn("revogada_em", "bigint")
        .addColumn("tv", "integer", (c) => c.notNull().defaultTo(0))
        .addColumn("ip", "text")
        .addColumn("agente", "text")
        .execute();
      await db.schema
        .createIndex("contas_sessoes_por_conta")
        .on("contas_sessoes")
        .columns(["conta_id", "expira_em"])
        .execute();
      await db.schema
        .createIndex("contas_sessoes_por_refresh")
        .on("contas_sessoes")
        .column("refresh_hash")
        .execute();
      await db.schema
        .createIndex("contas_sessoes_por_anterior")
        .on("contas_sessoes")
        .column("anterior_hash")
        .execute();
    },
    async down(db) {
      await db.schema.dropTable("contas_sessoes").execute();
    },
  },

  "004_cargos": {
    async up(db) {
      await db.schema
        .createTable("contas_cargos")
        .addColumn("id", "text", (c) => c.primaryKey())
        .addColumn("nome", "text", (c) => c.notNull())
        .addColumn("cor", "text", (c) => c.notNull())
        // Higher role = higher. Owner is off the table (infinity).
        .addColumn("posicao", "integer", (c) => c.notNull())
        .addColumn("permissoes", "text", (c) => c.notNull().defaultTo("[]"))
        // Seed roles cannot be deleted.
        .addColumn("sistema", "integer", (c) => c.notNull().defaultTo(0))
        .addColumn("criada_em", "bigint", (c) => c.notNull())
        .execute();
      await db.schema
        .createIndex("contas_cargos_por_posicao")
        .on("contas_cargos")
        .column("posicao")
        .execute();

      await db.schema
        .createTable("contas_membros")
        .addColumn("conta_id", "text", (c) => c.notNull())
        .addColumn("cargo_id", "text", (c) => c.notNull())
        .addColumn("criada_em", "bigint", (c) => c.notNull())
        .addPrimaryKeyConstraint("contas_membros_pk", ["conta_id", "cargo_id"])
        .execute();
      await db.schema
        .createIndex("contas_membros_por_cargo")
        .on("contas_membros")
        .column("cargo_id")
        .execute();
    },
    async down(db) {
      await db.schema.dropTable("contas_membros").execute();
      await db.schema.dropTable("contas_cargos").execute();
    },
  },

  "005_semente": {
    // Initial roles, like on Discord: Administrator, Moderator and Member. They are only born
    // during the first migration; then the Owner edits whatever he wants.
    async up(db) {
      await db
        .insertInto("contas_cargos")
        .values([
          {
            id: ADMIN_ROLE,
            nome: "Administrador",
            cor: "#ef806b",
            posicao: 80,
            permissoes: JSON.stringify(["administrador"]),
            sistema: 1,
            criada_em: Date.now(),
          },
          {
            id: MODERATOR_ROLE,
            nome: "Moderador",
            cor: "#f0c674",
            posicao: 50,
            permissoes: JSON.stringify([
              "moderar_chat",
              "gerenciar_efeitos",
            ]),
            sistema: 1,
            criada_em: Date.now(),
          },
          {
            id: MEMBER_ROLE,
            nome: "Membro",
            cor: "#c7f277",
            posicao: 10,
            permissoes: JSON.stringify([]),
            sistema: 1,
            criada_em: Date.now(),
          },
        ])
        .execute();
    },
    async down(db) {
      await db.deleteFrom("contas_cargos").execute();
    },
  },
  "006_nome_de_exibicao": {
    // `exibicao` is the nickname (how the person wants to be called); `exibicao_chave` is the
    // same thing in lower case, just so that the uniqueness does not depend on cash — the
    // `@nome` of the chat needs to point to just one person. `usuario_trocado_em` stores the
    // last login change, from which the period is counted.
    async up(db) {
      await db.schema
        .alterTable("contas")
        .addColumn("exibicao", "text")
        .execute();
      await db.schema
        .alterTable("contas")
        .addColumn("exibicao_chave", "text")
        .execute();
      await db.schema
        .alterTable("contas")
        .addColumn("usuario_trocado_em", "bigint")
        .execute();
      await db.schema
        .createIndex("contas_por_exibicao")
        .on("contas")
        .column("exibicao_chave")
        .execute();
    },
    async down(db) {
      await db.schema.dropIndex("contas_por_exibicao").execute();
      await db.schema.alterTable("contas").dropColumn("exibicao").execute();
      await db.schema
        .alterTable("contas")
        .dropColumn("exibicao_chave")
        .execute();
      await db.schema
        .alterTable("contas")
        .dropColumn("usuario_trocado_em")
        .execute();
    },
  },
  "007_idioma": {
    // Account language preference. Null = inherits the instance default (VERTICE_IDIOMA);
    // Whoever chose it in the app has the value recorded here.
    async up(db) {
      await db.schema
        .alterTable("contas")
        .addColumn("idioma", "text")
        .execute();
    },
    async down(db) {
      await db.schema.alterTable("contas").dropColumn("idioma").execute();
    },
  },
};


migrations["008_english_schema"] = migracaoEnglishSchema;

migrations["009_avatar"] = {
  async up(db) {
    await db.schema.alterTable("accounts").addColumn("avatar", "text").execute();
    await db.schema.alterTable("accounts").addColumn("avatar_mime", "text").execute();
  },
  async down(db) {
    await db.schema.alterTable("accounts").dropColumn("avatar_mime").execute();
    await db.schema.alterTable("accounts").dropColumn("avatar").execute();
  },
};

migrations["010_account_themes"] = {
  // Private themes linked to an account. Media lives in the theme storage;
  // this table keeps only the metadata JSON and the ownership.
  async up(db) {
    await db.schema
      .createTable("account_themes")
      .addColumn("id", "text", (c) => c.primaryKey())
      .addColumn("account_id", "text", (c) => c.notNull())
      .addColumn("json", "text", (c) => c.notNull())
      .addColumn("updated_at", "bigint", (c) => c.notNull())
      .execute();
    await db.schema
      .createIndex("account_themes_by_account")
      .on("account_themes")
      .column("account_id")
      .execute();
  },
  async down(db) {
    await db.schema.dropTable("account_themes").execute();
  },
};

migrations["011_account_app_storage"] = {
  // Per-account JSON storage exposed to visual apps through the sandbox bridge.
  async up(db) {
    await db.schema
      .createTable("account_app_storage")
      .addColumn("account_id", "text", (c) => c.notNull())
      .addColumn("app_id", "text", (c) => c.notNull())
      .addColumn("storage_key", "text", (c) => c.notNull())
      .addColumn("value", "text", (c) => c.notNull())
      .addColumn("updated_at", "bigint", (c) => c.notNull())
      .addPrimaryKeyConstraint("account_app_storage_pk", [
        "account_id",
        "app_id",
        "storage_key",
      ])
      .execute();
    await db.schema
      .createIndex("account_app_storage_by_account")
      .on("account_app_storage")
      .column("account_id")
      .execute();
  },
  async down(db) {
    await db.schema.dropTable("account_app_storage").execute();
  },
};
