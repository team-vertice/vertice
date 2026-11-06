// Everything that chat reads and writes to the database. Only queries — the rules (who can,
// when it expires) live in the service. You receive a Kysely and don't know which database it is.
//
// The schema is in English; the service and protocol continue to speak Portuguese.
const TYPE_TO_DB = {
  texto: "text",
  arquivo: "file",
  voz: "voice",
};
const DB_TYPE = {
  text: "texto",
  file: "arquivo",
  voice: "voz",
};

const withoutUndefined = (object) =>
  Object.fromEntries(
    Object.entries(object).filter(([, value]) => value !== undefined),
  );

const messageFrom = (row) =>
  row && {
    id: row.id,
    sala: row.room_code,
    autor: row.author,
    tipo: DB_TYPE[row.kind] ?? row.kind,
    texto: row.text,
    criada_em: row.created_at,
    fixada_em: row.pinned_at,
    fixada_por: row.pinned_by,
    arquivo_id: row.attachment_id,
    arquivo_nome: row.attachment_name,
    arquivo_mime: row.attachment_mime,
    arquivo_tamanho: row.attachment_size,
    previa: row.preview,
    excluida_em: row.deleted_at,
    autor_conta: row.author_account_id,
    autor_bot: row.author_is_bot,
  };

const messageValues = (message) =>
  withoutUndefined({
    id: message.id,
    room_code: message.sala,
    author: message.autor,
    kind:
      message.tipo === undefined
        ? undefined
        : (TYPE_TO_DB[message.tipo] ?? message.tipo),
    text: message.texto,
    created_at: message.criada_em,
    pinned_at: message.fixada_em,
    pinned_by: message.fixada_por,
    attachment_id: message.arquivo_id,
    attachment_name: message.arquivo_nome,
    attachment_mime: message.arquivo_mime,
    attachment_size: message.arquivo_tamanho,
    preview: message.previa,
    deleted_at: message.excluida_em,
    author_account_id: message.autor_conta,
    author_is_bot: message.autor_bot,
  });

export function createRepository(db) {
  const table = () => db.selectFrom("messages").selectAll();

  return {
    async insert(message) {
      await db
        .insertInto("messages")
        .values(messageValues(message))
        .execute();
    },

    get: (id) =>
      table()
        .where("id", "=", id)
        .executeTakeFirst()
        .then(messageFrom),

    getByFile: (fileId) =>
      table()
        .where("attachment_id", "=", fileId)
        .executeTakeFirst()
        .then(messageFrom),

    /**
 * Newest first, `limite + 1` to see if there are more.
 */
    async list(room, { antesDe: before, limite: limit }) {
      let query = table().where("room_code", "=", room);
      if (before) query = query.where("created_at", "<", before);
      const rows = await query
        .orderBy("created_at", "desc")
        .orderBy("id", "desc")
        .limit(limit + 1)
        .execute();
      return {
        linhas: rows.slice(0, limit).map(messageFrom),
        temMais: rows.length > limit,
      };
    },

    pinned: (room) =>
      table()
        .where("room_code", "=", room)
        .where("pinned_at", "is not", null)
        .orderBy("pinned_at", "desc")
        .execute()
        .then((rows) => rows.map(messageFrom)),

    /**
 * Replaces the contents with a tombstone; the line remains as a trail.
 */
    async deleteMessage(id, deletedAt) {
      await db
        .updateTable("messages")
        .set({
          text: null,
          preview: null,
          pinned_at: null,
          pinned_by: null,
          attachment_id: null,
          attachment_name: null,
          attachment_mime: null,
          attachment_size: null,
          deleted_at: deletedAt,
        })
        .where("id", "=", id)
        .execute();
    },

    async setPreview(id, preview) {
      await db
        .updateTable("messages")
        .set({ preview: JSON.stringify(preview) })
        .where("id", "=", id)
        .execute();
    },

    async setPinned(id, pinnedAt, pinnedBy) {
      await db
        .updateTable("messages")
        .set({ pinned_at: pinnedAt, pinned_by: pinnedBy })
        .where("id", "=", id)
        .execute();
    },

    /**
 * Delete and return what you deleted — whoever calls needs to clean the files.
 */
    async deleteFromRoom(room) {
      const rows = await table().where("room_code", "=", room).execute();
      await db.deleteFrom("messages").where("room_code", "=", room).execute();
      return rows.map(messageFrom);
    },

    async deleteExpired(limit) {
      const expired = (query) =>
        query
          .where("created_at", "<", limit)
          .where("pinned_at", "is", null)
          // The tombstone is the trail of exclusion: it does not disappear when cleaning up assets.
          .where("deleted_at", "is", null);
      const rows = await expired(table()).execute();
      await expired(db.deleteFrom("messages")).execute();
      return rows.map(messageFrom);
    },

    /**
 * Of the given ids, those that some item still references.
 */
    async referencedFiles(ids) {
      if (!ids.length) return new Set();
      const rows = await db
        .selectFrom("messages")
        .select("attachment_id")
        .where("attachment_id", "in", ids)
        .execute();
      return new Set(rows.map((row) => row.attachment_id));
    },

    /**
     * Everything a person wrote, across all rooms. Account authors are matched by the
     * immutable account id; guests (and legacy rows without id) by the name.
     */
    async deleteByAuthor({ contaId = null, nome = null }) {
      let query = table();
      if (contaId) query = query.where("author_account_id", "=", contaId);
      else query = query.where("author_account_id", "is", null).where("author", "=", nome);
      const rows = await query.execute();
      if (!rows.length) return [];
      await db
        .deleteFrom("messages")
        .where("id", "in", rows.map((row) => row.id))
        .execute();
      return rows.map(messageFrom);
    },

    async deleteOutside(rooms) {
      const outside = (query) =>
        rooms.length ? query.where("room_code", "not in", rooms) : query;
      const rows = await outside(table()).execute();
      await outside(db.deleteFrom("messages")).execute();
      return rows.map(messageFrom);
    },
  };
}
