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

// Links fora de ```código```; YouTube tem player próprio no cliente.
const LINK = /\bhttps?:\/\/[^\s<>"']+/i;
const DO_YOUTUBE = /^https?:\/\/(?:[\w-]+\.)?(?:youtube\.com|youtu\.be)\//i;
function linkParaPrevia(texto) {
  const semCodigo = texto.replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`/g, " ");
  const url = LINK.exec(semCodigo)?.[0]?.replace(/[.,;:!?)\]}'"]+$/, "");
  return url && !DO_YOUTUBE.test(url) ? url : null;
}

function lerPrevia(bruta) {
  try {
    return bruta ? JSON.parse(bruta) : null;
  } catch {
    return null;
  }
}

/**
 * @param {object} deps
 * @param {((url: string) => Promise<object|null>) | null} [deps.buscarPrevia]
 *   quem busca a prévia de um link (previa.js); null desliga as prévias
 */
export function criarServicoDeChat({
  repositorio,
  armazenamento,
  assinador,
  salas,
  dias,
  buscarPrevia = null,
  podeModerar = () => false,
  podeFixar = () => true,
  // Permissões por sala: quem pode ler/entrar e quem pode escrever. No modo
  // local as duas são sempre verdadeiras; no publicado quem responde é o
  // servidor, que conhece as exceções de @all, cargos e contas.
  podeAcessar = () => true,
  podeConversar = () => true,
  /*
   * Quem foi mencionado numa mensagem de texto. O chat não conhece contas nem
   * presença: ele só entrega `{ id, sala, texto, autor, autorConta }` para quem
   * sabe resolver isso (o servidor). `null` desliga os avisos de menção.
   */
  mencionar = null,
  agora = Date.now,
}) {
  const baldes = new WeakMap();

  const paraCliente = (linha) => {
    if (linha.excluida_em)
      return {
        id: linha.id,
        autor: linha.autor,
        autorId: linha.autor_conta ?? null,
        criadaEm: linha.criada_em,
        excluidaEm: linha.excluida_em,
      };
    return {
      id: linha.id,
      autor: linha.autor,
      autorId: linha.autor_conta ?? null,
      tipo: linha.tipo,
      texto: linha.texto ?? null,
      criadaEm: linha.criada_em,
      fixadaEm: linha.fixada_em ?? null,
      fixadaPor: linha.fixada_por ?? null,
      previa: lerPrevia(linha.previa),
      arquivo: linha.arquivo_id
        ? {
            nome: linha.arquivo_nome,
            mime: linha.arquivo_mime,
            tamanho: linha.arquivo_tamanho,
            url: urlDoArquivo(linha.arquivo_id),
          }
        : null,
    };
  };

  function urlDoArquivo(arquivoId) {
    const { exp, sig } = assinador.assinar(arquivoId, VALIDADE_DA_URL);
    return `/chat/arquivos/${arquivoId}?exp=${exp}&sig=${sig}`;
  }

  // Quem lê o chat de uma sala sem estar nela (só leitura, salas sem senha).
  const espectadores = new Map();
  const espiando = new WeakMap();

  /** Quem recebe o que acontece numa sala: os de dentro e os que só leem. */
  const destinatarios = (codigo) =>
    new Set([...salas.membros(codigo), ...(espectadores.get(codigo) ?? [])]);

  const paraSala = (codigo, mensagem) => {
    for (const quem of destinatarios(codigo)) salas.enviar(quem, mensagem);
  };

  /**
   * A sala em que a pessoa está escrevendo: **a que ela abriu** (a sala de
   * texto no centro ou o chat de outra sala na gaveta), porque é o que está na
   * tela, e sem isso a sala em que ela está. Antes era o contrário — quem estava
   * numa chamada e abria o chat de outra sala escrevia na própria, e a mensagem
   * aparecia no lugar errado.
   */
  const salaDoChat = (socket) =>
    espiando.get(socket) ?? salas.salaDe(socket) ?? null;

  function pararDeEspiar(socket) {
    const sala = espiando.get(socket);
    if (!sala) return;
    espiando.delete(socket);
    espectadores.get(sala)?.delete(socket);
  }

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
      sala: salaDoChat(socket),
      autor: socket.name,
      // A conta dona da mensagem não muda quando o nick muda.
      autor_conta: socket.conta?.id ?? socket.user?.id ?? null,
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
    for (const quem of destinatarios(linha.sala))
      salas.enviar(quem, {
        type: "chat:mensagem",
        mensagem,
        // Só quem mandou reconhece o id local, para trocar o "enviando".
        ...(quem === socket && idLocal ? { idLocal } : {}),
      });
    // Menção avisa fora da sala também (outra chamada, ou nenhuma), então não
    // passa pela lista de destinatários: quem resolve isso é o servidor.
    if (mencionar && linha.tipo === "texto" && linha.texto)
      void mencionar({
        id: linha.id,
        sala: linha.sala,
        texto: linha.texto,
        autor: linha.autor,
        autorConta: linha.autor_conta ?? null,
      }).catch((erro) =>
        console.warn("[chat] aviso de menção falhou:", erro.message),
      );
    return mensagem;
  }

  async function anexarPrevia(sala, id, link) {
    try {
      const previa = await buscarPrevia(link);
      if (!previa) return;
      await repositorio.definirPrevia(id, previa);
      paraSala(sala, { type: "chat:previa", id, previa });
    } catch (erro) {
      console.warn("[chat] prévia de link falhou:", erro.message);
    }
  }

  async function apagarArquivosDe(linhas) {
    await Promise.all(
      linhas.filter((l) => l.arquivo_id).map((l) => armazenamento.apagar(l.arquivo_id)),
    );
  }

  return {
    /**
     * `salaPedida` só vale para quem está espiando essa sala; sem ela, é o
     * chat da sala em que a pessoa está — e quem acabou de entrar deixa de
     * ser espectador.
     */
    async historico(socket, antesDe, salaPedida) {
      let sala = salas.salaDe(socket);
      if (salaPedida && salaPedida !== sala) {
        if (espiando.get(socket) !== salaPedida)
          return recusar(socket, "Abra o chat da sala antes de pedir as mensagens.");
        sala = salaPedida;
      } else if (sala) pararDeEspiar(socket);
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

    /**
     * Começa a ler o chat de uma sala sem entrar. Só salas sem senha; só leitura.
     * `senhaConferida` é usado pela sala de texto, cuja senha já foi validada pelo
     * servidor antes de abrir o canal.
     */
    async espiar(socket, codigo, { senhaConferida = false } = {}) {
      const sala = String(codigo ?? "").toUpperCase().slice(0, 8);
      if (!sala || !salas.salasExistentes().includes(sala)) return recusar(socket, "Sala não encontrada.");
      if (!podeAcessar(socket, sala))
        return recusar(socket, "Você não tem acesso a esta sala.");
      if (!senhaConferida && salas.salaProtegida?.(sala))
        return recusar(socket, "Esta sala tem senha: entre para ver o chat.");
      pararDeEspiar(socket);
      espiando.set(socket, sala);
      if (!espectadores.has(sala)) espectadores.set(sala, new Set());
      espectadores.get(sala).add(socket);
      await this.historico(socket, null, sala);
    },

    pararDeEspiar,
    salaDoChat,

    /** Socket fechado: não fica na lista de quem recebe. */
    aoDesconectar: pararDeEspiar,

    async enviarTexto(socket, texto, idLocal) {
      const sala = salaDoChat(socket);
      if (!sala) return recusar(socket, "Entre numa sala para escrever.");
      if (!podeConversar(socket, sala))
        return recusar(socket, "Você não pode enviar mensagens nesta sala.");
      const limpo = typeof texto === "string" ? texto.trim() : "";
      if (!limpo || limpo.length > MAXIMO_DE_CARACTERES)
        return recusar(socket, `Mensagens vão de 1 a ${MAXIMO_DE_CARACTERES} caracteres.`);
      if (!dentroDaRajada(socket))
        return recusar(socket, "Calma: muitas mensagens seguidas.");
      const mensagem = await publicar(
        socket,
        { tipo: "texto", texto: limpo },
        typeof idLocal === "string" ? idLocal.slice(0, 64) : null,
      );
      // A prévia vem depois, sem segurar a mensagem: buscar uma página leva
      // tempo, e a conversa não espera.
      const link = buscarPrevia && linkParaPrevia(limpo);
      if (link) void anexarPrevia(sala, mensagem.id, link);
    },

    /**
     * Um arquivo já gravado vira item da sala de quem enviou. Devolve null
     * quando a sala não aceita mais mensagens dessa pessoa (permissão mudou
     * no meio do upload): quem chama responde 403 e apaga o arquivo.
     */
    publicarArquivo(socket, { arquivoId, nome, mime, tamanho, tipo, idLocal }) {
      const sala = salaDoChat(socket);
      if (!sala || !podeConversar(socket, sala)) return null;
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

    /** O HTTP usa isto antes de aceitar o corpo: não vale subir o que será recusado. */
    podeConversar: (socket) => {
      const sala = salaDoChat(socket);
      return Boolean(sala) && podeConversar(socket, sala);
    },

    async excluir(socket, id) {
      const sala = salaDoChat(socket);
      const linha = sala && (await repositorio.obter(String(id ?? "")));
      // Item de outra sala ou já apagado: não confirma que existe.
      if (!linha || linha.sala !== sala || linha.excluida_em)
        return recusar(socket, "Mensagem não encontrada.");
      // Conta manda; o nome é só o desempate de quem não tem conta (visitante)
      // e das mensagens antigas, gravadas antes da coluna `autor_conta`.
      const minhaConta = socket.conta?.id ?? socket.user?.id ?? null;
      const minha = linha.autor_conta
        ? linha.autor_conta === minhaConta
        : linha.autor === socket.name;
      if (!minha && !podeModerar(socket))
        return recusar(socket, "Só quem enviou pode excluir esta mensagem.");
      const excluidaEm = agora();
      // Primeiro tira a referência do banco: se o armazenamento falhar, a
      // faxina de órfãos apaga o arquivo depois; nunca fica arquivo acessível.
      await repositorio.excluir(linha.id, excluidaEm);
      if (linha.arquivo_id) await armazenamento.apagar(linha.arquivo_id);
      paraSala(sala, {
        type: "chat:excluida",
        mensagem: paraCliente({ ...linha, excluida_em: excluidaEm }),
      });
    },

    async fixar(socket, id, fixar) {
      const sala = salaDoChat(socket);
      const linha = sala && (await repositorio.obter(String(id ?? "")));
      // Item de outra sala é como item inexistente: nem confirma que existe.
      if (!linha || linha.sala !== sala) return recusar(socket, "Mensagem não encontrada.");
      if (!podeFixar(socket))
        return recusar(socket, "Só quem modera pode fixar mensagens.");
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
      for (const quem of espectadores.get(codigo) ?? []) espiando.delete(quem);
      espectadores.delete(codigo);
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
