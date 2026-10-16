// Tudo o que o chat lê e grava no banco. Só queries — as regras (quem pode,
// quando expira) moram no serviço. Recebe um Kysely e não sabe qual banco é.
export function criarRepositorio(db) {
  const tabela = () => db.selectFrom("mensagens").selectAll();

  return {
    async inserir(mensagem) {
      await db.insertInto("mensagens").values(mensagem).execute();
    },

    obter: (id) => tabela().where("id", "=", id).executeTakeFirst(),

    obterPorArquivo: (arquivoId) =>
      tabela().where("arquivo_id", "=", arquivoId).executeTakeFirst(),

    /** As mais recentes primeiro, `limite + 1` para saber se há mais. */
    async listar(sala, { antesDe, limite }) {
      let consulta = tabela().where("sala", "=", sala);
      if (antesDe) consulta = consulta.where("criada_em", "<", antesDe);
      const linhas = await consulta
        .orderBy("criada_em", "desc")
        .orderBy("id", "desc")
        .limit(limite + 1)
        .execute();
      return { linhas: linhas.slice(0, limite), temMais: linhas.length > limite };
    },

    fixados: (sala) =>
      tabela()
        .where("sala", "=", sala)
        .where("fixada_em", "is not", null)
        .orderBy("fixada_em", "desc")
        .execute(),

    /** Substitui o conteúdo por uma lápide; a linha fica como rastro. */
    async excluir(id, excluidaEm) {
      await db
        .updateTable("mensagens")
        .set({
          texto: null,
          previa: null,
          fixada_em: null,
          fixada_por: null,
          arquivo_id: null,
          arquivo_nome: null,
          arquivo_mime: null,
          arquivo_tamanho: null,
          excluida_em: excluidaEm,
        })
        .where("id", "=", id)
        .execute();
    },

    /** Substitui o conteúdo por uma lápide; a linha fica como rastro. */
    async excluir(id, excluidaEm) {
      await db
        .updateTable("mensagens")
        .set({
          texto: null,
          previa: null,
          fixada_em: null,
          fixada_por: null,
          arquivo_id: null,
          arquivo_nome: null,
          arquivo_mime: null,
          arquivo_tamanho: null,
          excluida_em: excluidaEm,
        })
        .where("id", "=", id)
        .execute();
    },

    async definirPrevia(id, previa) {
      await db
        .updateTable("mensagens")
        .set({ previa: JSON.stringify(previa) })
        .where("id", "=", id)
        .execute();
    },

    async definirFixacao(id, fixadaEm, fixadaPor) {
      await db
        .updateTable("mensagens")
        .set({ fixada_em: fixadaEm, fixada_por: fixadaPor })
        .where("id", "=", id)
        .execute();
    },

    /** Apaga e devolve o que apagou — quem chama precisa limpar os arquivos. */
    async apagarDaSala(sala) {
      const linhas = await tabela().where("sala", "=", sala).execute();
      await db.deleteFrom("mensagens").where("sala", "=", sala).execute();
      return linhas;
    },

    async apagarVencidas(limite) {
      const vencidas = (consulta) =>
        consulta
          .where("criada_em", "<", limite)
          .where("fixada_em", "is", null)
          // A lápide é o rastro da exclusão: não some na faxina dos ativos.
          .where("excluida_em", "is", null);
      const linhas = await vencidas(tabela()).execute();
      await vencidas(db.deleteFrom("mensagens")).execute();
      return linhas;
    },

    /** Dos ids dados, os que algum item ainda referencia. */
    async arquivosReferenciados(ids) {
      if (!ids.length) return new Set();
      const linhas = await db
        .selectFrom("mensagens")
        .select("arquivo_id")
        .where("arquivo_id", "in", ids)
        .execute();
      return new Set(linhas.map((linha) => linha.arquivo_id));
    },

    async apagarForaDe(salas) {
      const fora = (consulta) =>
        salas.length ? consulta.where("sala", "not in", salas) : consulta;
      const linhas = await fora(tabela()).execute();
      await fora(db.deleteFrom("mensagens")).execute();
      return linhas;
    },
  };
}
