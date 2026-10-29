// Everything that chat reads and writes to the database. Only queries — the rules (who can,
// when it expires) live in the service. You receive a Kysely and don't know which database it is.
//
// The schema is in English; the service and protocol continue to speak Portuguese.
const TIPO_PARA_BANCO = {
  texto: "text",
  arquivo: "file",
  voz: "voice",
};
const TIPO_DO_BANCO = {
  text: "texto",
  file: "arquivo",
  voice: "voz",
};

const semUndefined = (objeto) =>
  Object.fromEntries(
    Object.entries(objeto).filter(([, valor]) => valor !== undefined),
  );

const mensagemDe = (linha) =>
  linha && {
    id: linha.id,
    sala: linha.room_code,
    autor: linha.author,
    tipo: TIPO_DO_BANCO[linha.kind] ?? linha.kind,
    texto: linha.text,
    criada_em: linha.created_at,
    fixada_em: linha.pinned_at,
    fixada_por: linha.pinned_by,
    arquivo_id: linha.attachment_id,
    arquivo_nome: linha.attachment_name,
    arquivo_mime: linha.attachment_mime,
    arquivo_tamanho: linha.attachment_size,
    previa: linha.preview,
    excluida_em: linha.deleted_at,
    autor_conta: linha.author_account_id,
    autor_bot: linha.author_is_bot,
  };

const valoresDaMensagem = (message) =>
  semUndefined({
    id: message.id,
    room_code: message.sala,
    author: message.autor,
    kind:
      message.tipo === undefined
        ? undefined
        : (TIPO_PARA_BANCO[message.tipo] ?? message.tipo),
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

export function criarRepositorio(db) {
  const tabela = () => db.selectFrom("messages").selectAll();

  return {
    async inserir(message) {
      await db
        .insertInto("messages")
        .values(valoresDaMensagem(message))
        .execute();
    },

    obter: (id) =>
      tabela()
        .where("id", "=", id)
        .executeTakeFirst()
        .then(mensagemDe),

    obterPorArquivo: (arquivoId) =>
      tabela()
        .where("attachment_id", "=", arquivoId)
        .executeTakeFirst()
        .then(mensagemDe),

    /**
 * Newest first, `limite + 1` to see if there are more.
 */
    async listar(room, { antesDe, limite }) {
      let consulta = tabela().where("room_code", "=", room);
      if (antesDe) consulta = consulta.where("created_at", "<", antesDe);
      const linhas = await consulta
        .orderBy("created_at", "desc")
        .orderBy("id", "desc")
        .limit(limite + 1)
        .execute();
      return {
        linhas: linhas.slice(0, limite).map(mensagemDe),
        temMais: linhas.length > limite,
      };
    },

    fixados: (room) =>
      tabela()
        .where("room_code", "=", room)
        .where("pinned_at", "is not", null)
        .orderBy("pinned_at", "desc")
        .execute()
        .then((linhas) => linhas.map(mensagemDe)),

    /**
 * Replaces the contents with a tombstone; the line remains as a trail.
 */
    async excluir(id, excluidaEm) {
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
          deleted_at: excluidaEm,
        })
        .where("id", "=", id)
        .execute();
    },

    async definirPrevia(id, previa) {
      await db
        .updateTable("messages")
        .set({ preview: JSON.stringify(previa) })
        .where("id", "=", id)
        .execute();
    },

    async definirFixacao(id, fixadaEm, fixadaPor) {
      await db
        .updateTable("messages")
        .set({ pinned_at: fixadaEm, pinned_by: fixadaPor })
        .where("id", "=", id)
        .execute();
    },

    /**
 * Delete and return what you deleted — whoever calls needs to clean the files.
 */
    async apagarDaSala(room) {
      const linhas = await tabela().where("room_code", "=", room).execute();
      await db.deleteFrom("messages").where("room_code", "=", room).execute();
      return linhas.map(mensagemDe);
    },

    async apagarVencidas(limite) {
      const vencidas = (consulta) =>
        consulta
          .where("created_at", "<", limite)
          .where("pinned_at", "is", null)
          // The tombstone is the trail of exclusion: it does not disappear when cleaning up assets.
          .where("deleted_at", "is", null);
      const linhas = await vencidas(tabela()).execute();
      await vencidas(db.deleteFrom("messages")).execute();
      return linhas.map(mensagemDe);
    },

    /**
 * Of the given ids, those that some item still references.
 */
    async arquivosReferenciados(ids) {
      if (!ids.length) return new Set();
      const linhas = await db
        .selectFrom("messages")
        .select("attachment_id")
        .where("attachment_id", "in", ids)
        .execute();
      return new Set(linhas.map((linha) => linha.attachment_id));
    },

    async apagarForaDe(rooms) {
      const fora = (consulta) =>
        rooms.length ? consulta.where("room_code", "not in", rooms) : consulta;
      const linhas = await fora(tabela()).execute();
      await fora(db.deleteFrom("messages")).execute();
      return linhas.map(mensagemDe);
    },
  };
}
