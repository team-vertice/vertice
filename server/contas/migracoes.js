// Migrações das contas, dos cargos e das sessões. Mesmo construtor de schema do
// chat, então valem igual em SQLite e Postgres. Uma migração nova vai no fim;
// as publicadas não mudam mais.
import { CARGO_ADMINISTRADOR, CARGO_MEMBRO, CARGO_MODERADOR } from "./cargos.js";
import { migracaoEnglishSchema } from "./migration-english.js";

export const migracoes = {
  "001_contas": {
    async up(db) {
      await db.schema
        .createTable("contas")
        .addColumn("id", "text", (c) => c.primaryKey())
        .addColumn("usuario", "text", (c) => c.notNull().unique())
        // Conta só-Google não tem senha: as duas colunas ficam nulas.
        .addColumn("sal", "text")
        .addColumn("hash", "text")
        .addColumn("email", "text")
        .addColumn("criada_em", "bigint", (c) => c.notNull())
        .addColumn("dono_em", "bigint")
        .addColumn("desativada_em", "bigint")
        // Token version: sobe quando a senha muda ou todas as sessões caem.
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
    // Uma conta pode ter várias identidades (hoje só Google). O par
    // provedor+sujeito é o que impede duas contas para o mesmo login social.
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
        // Nulo em convidado, que não é conta.
        .addColumn("conta_id", "text")
        // "conta" | "convidado"
        .addColumn("papel", "text", (c) => c.notNull())
        // Refresh opaco: no banco só o SHA-256. Nulo em convidado.
        .addColumn("refresh_hash", "text")
        // Hash anterior, para detectar reuso de refresh já rotacionado.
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
        // Maior posição = mais alto. Dono fica fora da tabela (infinito).
        .addColumn("posicao", "integer", (c) => c.notNull())
        .addColumn("permissoes", "text", (c) => c.notNull().defaultTo("[]"))
        // Cargos semente não podem ser apagados.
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
    // Cargos iniciais, como no Discord: Administrador, Moderador e Membro.
    // Só nascem na primeira migração; depois o Dono edita o que quiser.
    async up(db) {
      await db
        .insertInto("contas_cargos")
        .values([
          {
            id: CARGO_ADMINISTRADOR,
            nome: "Administrador",
            cor: "#ef806b",
            posicao: 80,
            permissoes: JSON.stringify(["administrador"]),
            sistema: 1,
            criada_em: Date.now(),
          },
          {
            id: CARGO_MODERADOR,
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
            id: CARGO_MEMBRO,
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
    // `exibicao` é o nick (como a pessoa quer ser chamada); `exibicao_chave` é a
    // mesma coisa em minúsculas, só para a unicidade não depender do caixa — o
    // `@nome` do chat precisa apontar para uma pessoa só. `usuario_trocado_em`
    // guarda a última troca de login, de onde o prazo é contado.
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
    // Preferência de idioma da conta. Nulo = herda o padrão da instância
    // (VERTICE_IDIOMA); quem escolheu no app tem o valor gravado aqui.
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


migracoes["008_english_schema"] = migracaoEnglishSchema;
