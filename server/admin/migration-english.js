// Translates the administrative panel schema into English without losing data.
export const englishSchemaMigration = {
  async up(db) {
    await db.schema
      .dropIndex("admin_eventos_por_quando")
      .ifExists()
      .execute();

    await db.schema
      .alterTable("admin_eventos")
      .renameColumn("quando", "at")
      .execute();
    await db.schema
      .alterTable("admin_eventos")
      .renameColumn("nivel", "level")
      .execute();
    await db.schema
      .alterTable("admin_eventos")
      .renameColumn("origem", "source")
      .execute();
    await db.schema
      .alterTable("admin_eventos")
      .renameColumn("mensagem", "message")
      .execute();
    await db.schema
      .alterTable("admin_eventos")
      .renameColumn("dados", "data")
      .execute();
    await db.schema
      .alterTable("admin_eventos")
      .renameTo("admin_events")
      .execute();

    await db.schema
      .alterTable("admin_instaladores")
      .renameColumn("sistema", "system")
      .execute();
    await db.schema
      .alterTable("admin_instaladores")
      .renameColumn("rotulo", "label")
      .execute();
    await db.schema
      .alterTable("admin_instaladores")
      .renameColumn("versao", "version")
      .execute();
    await db.schema
      .alterTable("admin_instaladores")
      .renameColumn("nome", "name")
      .execute();
    await db.schema
      .alterTable("admin_instaladores")
      .renameColumn("tamanho", "size")
      .execute();
    await db.schema
      .alterTable("admin_instaladores")
      .renameColumn("enviado_em", "uploaded_at")
      .execute();
    await db.schema
      .alterTable("admin_instaladores")
      .renameTo("admin_installers")
      .execute();

    await db.schema
      .createIndex("admin_events_by_time")
      .on("admin_events")
      .column("at")
      .execute();
  },

  async down(db) {
    await db.schema.dropIndex("admin_events_by_time").ifExists().execute();

    await db.schema
      .alterTable("admin_installers")
      .renameTo("admin_instaladores")
      .execute();
    const voltarInstalador = async (pares) => {
      for (const [de, para] of pares)
        await db.schema
          .alterTable("admin_instaladores")
          .renameColumn(de, para)
          .execute();
    };
    await voltarInstalador([
      ["system", "sistema"],
      ["label", "rotulo"],
      ["version", "versao"],
      ["name", "nome"],
      ["size", "tamanho"],
      ["uploaded_at", "enviado_em"],
    ]);

    await db.schema.alterTable("admin_events").renameTo("admin_eventos").execute();
    const voltarEvento = async (pares) => {
      for (const [de, para] of pares)
        await db.schema
          .alterTable("admin_eventos")
          .renameColumn(de, para)
          .execute();
    };
    await voltarEvento([
      ["at", "quando"],
      ["level", "nivel"],
      ["source", "origem"],
      ["message", "mensagem"],
      ["data", "dados"],
    ]);

    await db.schema
      .createIndex("admin_eventos_por_quando")
      .on("admin_eventos")
      .column("quando")
      .execute();
  },
};
