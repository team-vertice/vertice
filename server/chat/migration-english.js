// Traduz o schema do chat para inglês sem perder dados. Os valores de sistema
// (`tipo`) também passam para inglês; a borda do repositório converte de volta
// para o vocabulário do protocolo, que continua em português.
export const migracaoEnglishSchema = {
  async up(db) {
    await db.schema.dropIndex("mensagens_por_sala").ifExists().execute();
    await db.schema.dropIndex("mensagens_por_autor").ifExists().execute();

    await db.schema
      .alterTable("mensagens")
      .renameColumn("sala", "room_code")
      .execute();
    await db.schema
      .alterTable("mensagens")
      .renameColumn("autor", "author")
      .execute();
    await db.schema
      .alterTable("mensagens")
      .renameColumn("tipo", "kind")
      .execute();
    await db.schema
      .alterTable("mensagens")
      .renameColumn("texto", "text")
      .execute();
    await db.schema
      .alterTable("mensagens")
      .renameColumn("criada_em", "created_at")
      .execute();
    await db.schema
      .alterTable("mensagens")
      .renameColumn("fixada_em", "pinned_at")
      .execute();
    await db.schema
      .alterTable("mensagens")
      .renameColumn("fixada_por", "pinned_by")
      .execute();
    await db.schema
      .alterTable("mensagens")
      .renameColumn("arquivo_id", "attachment_id")
      .execute();
    await db.schema
      .alterTable("mensagens")
      .renameColumn("arquivo_nome", "attachment_name")
      .execute();
    await db.schema
      .alterTable("mensagens")
      .renameColumn("arquivo_mime", "attachment_mime")
      .execute();
    await db.schema
      .alterTable("mensagens")
      .renameColumn("arquivo_tamanho", "attachment_size")
      .execute();
    await db.schema
      .alterTable("mensagens")
      .renameColumn("previa", "preview")
      .execute();
    await db.schema
      .alterTable("mensagens")
      .renameColumn("excluida_em", "deleted_at")
      .execute();
    await db.schema
      .alterTable("mensagens")
      .renameColumn("autor_conta", "author_account_id")
      .execute();
    await db.schema
      .alterTable("mensagens")
      .renameColumn("autor_bot", "author_is_bot")
      .execute();

    await db.schema.alterTable("mensagens").renameTo("messages").execute();

    await db
      .updateTable("messages")
      .set({ kind: "text" })
      .where("kind", "=", "texto")
      .execute();
    await db
      .updateTable("messages")
      .set({ kind: "file" })
      .where("kind", "=", "arquivo")
      .execute();
    await db
      .updateTable("messages")
      .set({ kind: "voice" })
      .where("kind", "=", "voz")
      .execute();

    await db.schema
      .createIndex("messages_by_room")
      .on("messages")
      .columns(["room_code", "created_at"])
      .execute();
    await db.schema
      .createIndex("messages_by_author")
      .on("messages")
      .column("author_account_id")
      .execute();
  },

  async down(db) {
    await db.schema.dropIndex("messages_by_room").ifExists().execute();
    await db.schema.dropIndex("messages_by_author").ifExists().execute();

    await db
      .updateTable("messages")
      .set({ kind: "texto" })
      .where("kind", "=", "text")
      .execute();
    await db
      .updateTable("messages")
      .set({ kind: "arquivo" })
      .where("kind", "=", "file")
      .execute();
    await db
      .updateTable("messages")
      .set({ kind: "voz" })
      .where("kind", "=", "voice")
      .execute();

    await db.schema.alterTable("messages").renameTo("mensagens").execute();

    const revert = async (pares) => {
      for (const [de, para] of pares)
        await db.schema
          .alterTable("mensagens")
          .renameColumn(de, para)
          .execute();
    };
    await revert([
      ["room_code", "sala"],
      ["author", "autor"],
      ["kind", "tipo"],
      ["text", "texto"],
      ["created_at", "criada_em"],
      ["pinned_at", "fixada_em"],
      ["pinned_by", "fixada_por"],
      ["attachment_id", "arquivo_id"],
      ["attachment_name", "arquivo_nome"],
      ["attachment_mime", "arquivo_mime"],
      ["attachment_size", "arquivo_tamanho"],
      ["preview", "previa"],
      ["deleted_at", "excluida_em"],
      ["author_account_id", "autor_conta"],
      ["author_is_bot", "autor_bot"],
    ]);

    await db.schema
      .createIndex("mensagens_por_sala")
      .on("mensagens")
      .columns(["sala", "criada_em"])
      .execute();
    await db.schema
      .createIndex("mensagens_por_autor")
      .on("mensagens")
      .column("autor_conta")
      .execute();
  },
};
