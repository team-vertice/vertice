// Tudo o que o chat lê e grava no banco. Só queries — as regras (quem pode,
// quando expira) moram no serviço. Recebe um Kysely e não sabe qual banco é.
//
// O schema é em inglês; o serviço e o protocolo continuam falando português.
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

const valoresDaMensagem = (mensagem) =>
  semUndefined({
    id: mensagem.id,
    room_code: mensagem.sala,
    author: mensagem.autor,
    kind:
      mensagem.tipo === undefined
        ? undefined
        : (TIPO_PARA_BANCO[mensagem.tipo] ?? mensagem.tipo),
    text: mensagem.texto,
    created_at: mensagem.criada_em,
    pinned_at: mensagem.fixada_em,
    pinned_by: mensagem.fixada_por,
    attachment_id: mensagem.arquivo_id,
    attachment_name: mensagem.arquivo_nome,
    attachment_mime: mensagem.arquivo_mime,
    attachment_size: mensagem.arquivo_tamanho,
    preview: mensagem.previa,
    deleted_at: mensagem.excluida_em,
    author_account_id: mensagem.autor_conta,
    author_is_bot: mensagem.autor_bot,
  });

export function criarRepositorio(db) {
  const tabela = () => db.selectFrom("messages").selectAll();

  return {
    async inserir(mensagem) {
      await db
        .insertInto("messages")
        .values(valoresDaMensagem(mensagem))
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

    /** As mais recentes primeiro, `limite + 1` para saber se há mais. */
    async listar(sala, { antesDe, limite }) {
      let consulta = tabela().where("room_code", "=", sala);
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

    fixados: (sala) =>
      tabela()
        .where("room_code", "=", sala)
        .where("pinned_at", "is not", null)
        .orderBy("pinned_at", "desc")
        .execute()
        .then((linhas) => linhas.map(mensagemDe)),

    /** Substitui o conteúdo por uma lápide; a linha fica como rastro. */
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

    /** Apaga e devolve o que apagou — quem chama precisa limpar os arquivos. */
    async apagarDaSala(sala) {
      const linhas = await tabela().where("room_code", "=", sala).execute();
      await db.deleteFrom("messages").where("room_code", "=", sala).execute();
      return linhas.map(mensagemDe);
    },

    async apagarVencidas(limite) {
      const vencidas = (consulta) =>
        consulta
          .where("created_at", "<", limite)
          .where("pinned_at", "is", null)
          // A lápide é o rastro da exclusão: não some na faxina dos ativos.
          .where("deleted_at", "is", null);
      const linhas = await vencidas(tabela()).execute();
      await vencidas(db.deleteFrom("messages")).execute();
      return linhas.map(mensagemDe);
    },

    /** Dos ids dados, os que algum item ainda referencia. */
    async arquivosReferenciados(ids) {
      if (!ids.length) return new Set();
      const linhas = await db
        .selectFrom("messages")
        .select("attachment_id")
        .where("attachment_id", "in", ids)
        .execute();
      return new Set(linhas.map((linha) => linha.attachment_id));
    },

    async apagarForaDe(salas) {
      const fora = (consulta) =>
        salas.length ? consulta.where("room_code", "not in", salas) : consulta;
      const linhas = await fora(tabela()).execute();
      await fora(db.deleteFrom("messages")).execute();
      return linhas.map(mensagemDe);
    },
  };
}
