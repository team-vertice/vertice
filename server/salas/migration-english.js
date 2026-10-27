// Traduz o schema das salas para inglês sem perder dados. O tipo da sala é
// gravado como `voice`/`text`; a persistência converte de volta para o
// vocabulário do protocolo.
export const migracaoEnglishSchema = {
  async up(db) {
    await db.schema.dropIndex("salas_por_criacao").ifExists().execute();

    await db.schema.alterTable("salas").renameColumn("nome", "name").execute();
    await db.schema
      .alterTable("salas")
      .renameColumn("descricao", "description")
      .execute();
    await db.schema.alterTable("salas").renameColumn("icone", "icon").execute();
    await db.schema
      .alterTable("salas")
      .renameColumn("senha_sal", "password_salt")
      .execute();
    await db.schema
      .alterTable("salas")
      .renameColumn("senha_chave", "password_hash")
      .execute();
    await db.schema
      .alterTable("salas")
      .renameColumn("dono_conta_id", "owner_account_id")
      .execute();
    await db.schema
      .alterTable("salas")
      .renameColumn("permanente", "permanent")
      .execute();
    await db.schema
      .alterTable("salas")
      .renameColumn("temporaria", "temporary")
      .execute();
    await db.schema
      .alterTable("salas")
      .renameColumn("permissoes", "permissions")
      .execute();
    await db.schema
      .alterTable("salas")
      .renameColumn("criada_em", "created_at")
      .execute();
    await db.schema.alterTable("salas").renameColumn("tipo", "kind").execute();
    await db.schema
      .alterTable("salas")
      .renameColumn("herda_grupo", "inherits_group")
      .execute();

    await db.schema.alterTable("salas").renameTo("rooms").execute();

    await db
      .updateTable("rooms")
      .set({ kind: "voice" })
      .where("kind", "=", "voz")
      .execute();
    await db
      .updateTable("rooms")
      .set({ kind: "text" })
      .where("kind", "=", "texto")
      .execute();

    await db.schema
      .alterTable("salas_grupos")
      .renameColumn("chave", "key")
      .execute();
    await db.schema
      .alterTable("salas_grupos")
      .renameColumn("valor", "value")
      .execute();
    await db.schema
      .alterTable("salas_grupos")
      .renameTo("room_groups")
      .execute();

    await db.schema
      .createIndex("rooms_by_creation")
      .on("rooms")
      .column("created_at")
      .execute();
  },

  async down(db) {
    await db.schema.dropIndex("rooms_by_creation").ifExists().execute();

    await db
      .updateTable("rooms")
      .set({ kind: "voz" })
      .where("kind", "=", "voice")
      .execute();
    await db
      .updateTable("rooms")
      .set({ kind: "texto" })
      .where("kind", "=", "text")
      .execute();

    await db.schema.alterTable("room_groups").renameTo("salas_grupos").execute();
    await db.schema
      .alterTable("salas_grupos")
      .renameColumn("key", "chave")
      .execute();
    await db.schema
      .alterTable("salas_grupos")
      .renameColumn("value", "valor")
      .execute();

    await db.schema.alterTable("rooms").renameTo("salas").execute();

    const voltar = async (pares) => {
      for (const [de, para] of pares)
        await db.schema
          .alterTable("salas")
          .renameColumn(de, para)
          .execute();
    };
    await voltar([
      ["name", "nome"],
      ["description", "descricao"],
      ["icon", "icone"],
      ["password_salt", "senha_sal"],
      ["password_hash", "senha_chave"],
      ["owner_account_id", "dono_conta_id"],
      ["permanent", "permanente"],
      ["temporary", "temporaria"],
      ["permissions", "permissoes"],
      ["created_at", "criada_em"],
      ["kind", "tipo"],
      ["inherits_group", "herda_grupo"],
    ]);

    await db.schema
      .createIndex("salas_por_criacao")
      .on("salas")
      .column("criada_em")
      .execute();
  },
};
