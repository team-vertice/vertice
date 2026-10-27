// Migrações do chat, escritas com o construtor de schema do Kysely para valer
// igual em SQLite e Postgres. Uma nova vai no fim, com nome que ordene depois
// das anteriores; as já publicadas não mudam mais.
import { migracaoEnglishSchema } from "./migration-english.js";

export const migracoes = {
  "001_mensagens": {
    async up(db) {
      await db.schema
        .createTable("mensagens")
        .addColumn("id", "text", (coluna) => coluna.primaryKey())
        .addColumn("sala", "text", (coluna) => coluna.notNull())
        .addColumn("autor", "text", (coluna) => coluna.notNull())
        // texto | arquivo | voz
        .addColumn("tipo", "text", (coluna) => coluna.notNull())
        .addColumn("texto", "text")
        // Carimbos em milissegundos desde a época, como Date.now().
        .addColumn("criada_em", "bigint", (coluna) => coluna.notNull())
        .addColumn("fixada_em", "bigint")
        .addColumn("fixada_por", "text")
        // Um item tem no máximo um anexo, então ele mora na própria linha.
        .addColumn("arquivo_id", "text", (coluna) => coluna.unique())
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
    // Prévia do primeiro link (título, descrição, imagem), como JSON. Buscada
    // uma vez, depois de a mensagem sair; vazia até lá ou se não houver.
    async up(db) {
      await db.schema.alterTable("mensagens").addColumn("previa", "text").execute();
    },
    async down(db) {
      await db.schema.alterTable("mensagens").dropColumn("previa").execute();
    },
  },
  "003_lapide_de_exclusao": {
    // Exclusão é lógica: autor, horário e a lápide continuam no histórico,
    // mas texto, prévia, anexo e fixação somem. A lápide não expira.
    async up(db) {
      await db.schema.alterTable("mensagens").addColumn("excluida_em", "bigint").execute();
    },
    async down(db) {
      await db.schema.alterTable("mensagens").dropColumn("excluida_em").execute();
    },
  },
  "004_autor_conta": {
    // O nome de exibição muda, o autor não: guardar a conta ao lado do nome é o
    // que mantém "só quem enviou apaga" valendo depois de um nick novo.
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
    // Mensagem de bot: o cliente mostra a marca ao lado do nome, e o histórico
    // também precisa dela. Fica gravado (e não deduzido na hora) porque o bot
    // pode ser apagado depois e a mensagem continua sendo de um bot.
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

migracoes["006_english_schema"] = migracaoEnglishSchema;
