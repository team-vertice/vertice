// Regras do chat: quem pode ler e escrever, o que fica, o que vence, quem fica
// sabendo. Não conhece WebSocket, HTTP nem qual banco está por baixo — só as
// interfaces que recebe.
import { randomUUID } from "node:crypto";

const TAMANHO_DA_PAGINA = 100;
const MAXIMO_DE_CARACTERES = 4000;
// Validade das URLs de download. O histórico é reenviado a cada entrada na
// sala, com assinaturas novas; isto só precisa cobrir uma sessão longa.
const VALIDADE_DA_URL = 7 * 24 * 60 * 60 * 1000;
// Rajada aceitável por pessoa: 10 mensagens a cada 10 s.
const RAJADA = { capacidade: 10, recargaMs: 1000 };

export function criarServicoDeChat({
  repositorio,
  armazenamento,
  assinador,
  salas,
  dias,
  agora = Date.now,
}) {
  const baldes = new WeakMap();

  const paraCliente = (linha) => ({
    id: linha.id,
    autor: linha.autor,
    tipo: linha.tipo,
    texto: linha.texto ?? null,
    criadaEm: linha.criada_em,
    fixadaEm: linha.fixada_em ?? null,
    fixadaPor: linha.fixada_por ?? null,
    arquivo: linha.arquivo_id
      ? {
          nome: linha.arquivo_nome,
          mime: linha.arquivo_mime,
          tamanho: linha.arquivo_tamanho,
          url: urlDoArquivo(linha.arquivo_id),
        }
      : null,
  });

  function urlDoArquivo(arquivoId) {
    const { exp, sig } = assinador.assinar(arquivoId, VALIDADE_DA_URL);
    return `/chat/arquivos/${arquivoId}?exp=${exp}&sig=${sig}`;
  }

  const paraSala = (codigo, mensagem) => {
    for (const membro of salas.membros(codigo)) salas.enviar(membro, mensagem);
  };

  const recusar = (socket, motivo) =>
    salas.enviar(socket, { type: "chat:erro", message: motivo });

  function dentroDaRajada(socket) {
    const momento = agora();
    const balde = baldes.get(socket) ?? { fichas: RAJADA.capacidade, em: momento };
    balde.fichas = Math.min(
      RAJADA.capacidade,
      balde.fichas + (momento - balde.em) / RAJADA.recargaMs,
    );
    balde.em = momento;
    baldes.set(socket, balde);
    if (balde.fichas < 1) return false;
    balde.fichas -= 1;
    return true;
  }

  async function publicar(socket, campos, idLocal) {
    const linha = {
      id: randomUUID(),
      sala: salas.salaDe(socket),
      autor: socket.name,
      criada_em: agora(),
      fixada_em: null,
      fixada_por: null,
      texto: null,
      arquivo_id: null,
      arquivo_nome: null,
      arquivo_mime: null,
      arquivo_tamanho: null,
      ...campos,
    };
    await repositorio.inserir(linha);
    const mensagem = paraCliente(linha);
    for (const membro of salas.membros(linha.sala))
      salas.enviar(membro, {
        type: "chat:mensagem",
        mensagem,
        // Só quem mandou reconhece o id local, para trocar o "enviando".
        ...(membro === socket && idLocal ? { idLocal } : {}),
      });
    return mensagem;
  }

  async function apagarArquivosDe(linhas) {
    await Promise.all(
      linhas.filter((l) => l.arquivo_id).map((l) => armazenamento.apagar(l.arquivo_id)),
    );
  }

  return {
    async historico(socket, antesDe) {
      const sala = salas.salaDe(socket);
      if (!sala) return recusar(socket, "Entre numa sala para ver o chat.");
      const { linhas, temMais } = await repositorio.listar(sala, {
        antesDe: Number(antesDe) || null,
        limite: TAMANHO_DA_PAGINA,
      });
      // Só a primeira página leva os fixados; as seguintes são só rolagem.
      const fixados = antesDe ? [] : await repositorio.fixados(sala);
      salas.enviar(socket, {
        type: "chat:historico",
        sala,
        antesDe: antesDe ?? null,
        mensagens: linhas.reverse().map(paraCliente),
        fixados: fixados.map(paraCliente),
        temMais,
      });
    },

    async enviarTexto(socket, texto, idLocal) {
      if (!salas.salaDe(socket)) return recusar(socket, "Entre numa sala para escrever.");
      const limpo = typeof texto === "string" ? texto.trim() : "";
      if (!limpo || limpo.length > MAXIMO_DE_CARACTERES)
        return recusar(socket, `Mensagens vão de 1 a ${MAXIMO_DE_CARACTERES} caracteres.`);
      if (!dentroDaRajada(socket))
        return recusar(socket, "Calma: muitas mensagens seguidas.");
      await publicar(
        socket,
        { tipo: "texto", texto: limpo },
        typeof idLocal === "string" ? idLocal.slice(0, 64) : null,
      );
    },

    /** Um arquivo já gravado vira item da sala de quem enviou. */
    publicarArquivo(socket, { arquivoId, nome, mime, tamanho, tipo, idLocal }) {
      return publicar(
        socket,
        {
          tipo: tipo === "voz" ? "voz" : "arquivo",
          arquivo_id: arquivoId,
          arquivo_nome: nome,
          arquivo_mime: mime,
          arquivo_tamanho: tamanho,
        },
        idLocal,
      );
    },

    async fixar(socket, id, fixar) {
      const sala = salas.salaDe(socket);
      const linha = sala && (await repositorio.obter(String(id ?? "")));
      // Item de outra sala é como item inexistente: nem confirma que existe.
      if (!linha || linha.sala !== sala) return recusar(socket, "Mensagem não encontrada.");
      const fixadaEm = fixar ? agora() : null;
      const fixadaPor = fixar ? socket.name : null;
      await repositorio.definirFixacao(linha.id, fixadaEm, fixadaPor);
      paraSala(sala, {
        type: "chat:fixacao",
        mensagem: paraCliente({ ...linha, fixada_em: fixadaEm, fixada_por: fixadaPor }),
      });
    },

    /** Quem pode baixar um arquivo: só quem tem a URL assinada. */
    async arquivoParaBaixar(arquivoId) {
      return repositorio.obterPorArquivo(arquivoId);
    },

    async aoSalaRemovida(codigo) {
      await apagarArquivosDe(await repositorio.apagarDaSala(codigo));
    },

    /** Itens vencidos e não fixados somem, com seus arquivos. */
    async limpar() {
      if (!dias) return;
      const vencidas = await repositorio.apagarVencidas(agora() - dias * 86_400_000);
      await apagarArquivosDe(vencidas);
      const porSala = Map.groupBy(vencidas, (linha) => linha.sala);
      for (const [sala, linhas] of porSala)
        paraSala(sala, { type: "chat:removidas", ids: linhas.map((l) => l.id) });
    },

    /**
     * Na partida: salas criadas não sobrevivem a um reinício, e o chat delas
     * também não. Depois, o caminho inverso — arquivo guardado que nenhum item
     * referencia (banco trocado, queda entre gravar o arquivo e o item). A
     * limpeza normal parte do banco e nunca veria esses.
     */
    async limparOrfas() {
      await apagarArquivosDe(await repositorio.apagarForaDe(salas.salasExistentes()));
      const guardados = [];
      for await (const id of armazenamento.listar()) guardados.push(id);
      // Em lotes: uma lista de milhares de ids numa consulta só estoura limites
      // de parâmetros do SQLite.
      for (let inicio = 0; inicio < guardados.length; inicio += 500) {
        const lote = guardados.slice(inicio, inicio + 500);
        const usados = await repositorio.arquivosReferenciados(lote);
        await Promise.all(lote.filter((id) => !usados.has(id)).map((id) => armazenamento.apagar(id)));
      }
    },
  };
}
