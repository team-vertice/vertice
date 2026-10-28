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
function linkParaPrevia(text) {
  const semCodigo = text.replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`/g, " ");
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
    // Bot não é conta: a marca vai no item, e o cliente usa isso para o selo.
    const autorBot = Boolean(linha.autor_bot);
    if (linha.excluida_em)
      return {
        id: linha.id,
        autor: linha.autor,
        autorId: linha.autor_conta ?? null,
        autorBot,
        criadaEm: linha.criada_em,
        excluidaEm: linha.excluida_em,
      };
    return {
      id: linha.id,
      autor: linha.autor,
      autorId: linha.autor_conta ?? null,
      autorBot,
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
  // Quem recebe o chat de canais por inscrição — é assim que o bot ouve as
  // salas que o painel liberou. Diferente de `espiando`, são várias salas por
  // socket e nenhuma delas vira alvo de escrita.
  const observadores = new Map();
  const observando = new WeakMap();

  /** Quem recebe o que acontece numa sala: os de dentro, os que só leem e os inscritos. */
  const destinatarios = (codigo) =>
    new Set([
      ...salas.membros(codigo),
      ...(espectadores.get(codigo) ?? []),
      ...(observadores.get(codigo) ?? []),
    ]);

  const paraSala = (codigo, message) => {
    for (const quem of destinatarios(codigo)) salas.enviar(quem, message);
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
    const room = espiando.get(socket);
    if (!room) return;
    espiando.delete(socket);
    espectadores.get(room)?.delete(socket);
  }

  function pararDeObservar(socket) {
    for (const room of observando.get(socket) ?? [])
      observadores.get(room)?.delete(socket);
    observando.delete(socket);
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

  async function publicar(socket, campos, idLocal, salaDoEnvio = salaDoChat(socket)) {
    const linha = {
      id: randomUUID(),
      sala: salaDoEnvio,
      autor: socket.name,
      // A conta dona da mensagem não muda quando o nick muda.
      autor_conta: socket.conta?.id ?? socket.user?.id ?? null,
      // Bot não tem conta: a marca fica gravada para o selo no cliente.
      autor_bot: socket.conta?.bot ? 1 : 0,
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
    const message = paraCliente(linha);
    for (const quem of destinatarios(linha.sala))
      salas.enviar(quem, {
        type: "chat:mensagem",
        // A sala vai no envelope: quem ouve por inscrição (o bot) recebe de
        // vários canais e precisa saber de qual é cada mensagem.
        sala: linha.sala,
        mensagem: message,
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
      }).catch((error) =>
        console.warn("[chat] aviso de menção falhou:", error.message),
      );
    return message;
  }

  /** Regras de um texto publicado numa sala — as mesmas para a tela e para o bot. */
  async function enviarTextoNaSala(socket, room, text, idLocal) {
    if (!room) return recusar(socket, "Entre numa sala para escrever.");
    if (!podeConversar(socket, room))
      return recusar(socket, "Você não pode enviar mensagens nesta sala.");
    const clean = typeof text === "string" ? text.trim() : "";
    if (!clean || clean.length > MAXIMO_DE_CARACTERES)
      return recusar(socket, `Mensagens vão de 1 a ${MAXIMO_DE_CARACTERES} caracteres.`);
    if (!dentroDaRajada(socket))
      return recusar(socket, "Calma: muitas mensagens seguidas.");
    const message = await publicar(socket, { tipo: "texto", texto: clean }, idLocal, room);
    // A prévia vem depois, sem segurar a mensagem: buscar uma página leva
    // tempo, e a conversa não espera.
    const link = buscarPrevia && linkParaPrevia(clean);
    if (link) void anexarPrevia(room, message.id, link);
    return message;
  }

  async function anexarPrevia(room, id, link) {
    try {
      const previa = await buscarPrevia(link);
      if (!previa) return;
      await repositorio.definirPrevia(id, previa);
      paraSala(room, { type: "chat:previa", id, previa });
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
      let room = salas.salaDe(socket);
      if (salaPedida && salaPedida !== room) {
        if (espiando.get(socket) !== salaPedida)
          return recusar(socket, "Abra o chat da sala antes de pedir as mensagens.");
        room = salaPedida;
      } else if (room) pararDeEspiar(socket);
      if (!room) return recusar(socket, "Entre numa sala para ver o chat.");
      const { linhas, temMais } = await repositorio.listar(room, {
        antesDe: Number(antesDe) || null,
        limite: TAMANHO_DA_PAGINA,
      });
      // Só a primeira página leva os fixados; as seguintes são só rolagem.
      const fixados = antesDe ? [] : await repositorio.fixados(room);
      salas.enviar(socket, {
        type: "chat:historico",
        sala: room,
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
      const room = String(codigo ?? "").toUpperCase().slice(0, 8);
      if (!room || !salas.salasExistentes().includes(room)) return recusar(socket, "Sala não encontrada.");
      if (!podeAcessar(socket, room))
        return recusar(socket, "Você não tem acesso a esta sala.");
      if (!senhaConferida && salas.salaProtegida?.(room))
        return recusar(socket, "Esta sala tem senha: entre para ver o chat.");
      pararDeEspiar(socket);
      espiando.set(socket, room);
      if (!espectadores.has(room)) espectadores.set(room, new Set());
      espectadores.get(room).add(socket);
      await this.historico(socket, null, room);
    },

    pararDeEspiar,
    salaDoChat,

    /** Socket fechado: sai da lista de quem recebe (leitura e inscrição). */
    aoDesconectar(socket) {
      pararDeEspiar(socket);
      pararDeObservar(socket);
    },

    async enviarTexto(socket, text, idLocal) {
      return enviarTextoNaSala(
        socket,
        salaDoChat(socket),
        text,
        typeof idLocal === "string" ? idLocal.slice(0, 64) : null,
      );
    },

    /**
     * Escreve num canal escolhido, sem passar por "sala aberta na tela". É o
     * caminho do bot (`POST /api/bots/channels/:code/messages` e a ação
     * `mensagem` do gateway): o escopo de canal é conferido por quem chama.
     */
    async enviarTextoEm(socket, codigo, text) {
      const room = String(codigo ?? "").toUpperCase().slice(0, 8);
      if (!room || !salas.salasExistentes().includes(room))
        return recusar(socket, "Sala não encontrada.");
      return enviarTextoNaSala(socket, room, text, null);
    },

    /**
     * Inscrição de leitura em vários canais — o bot ouve os canais que o painel
     * liberou sem entrar em nenhum. Devolve os que existem e são acessíveis.
     */
    observar(socket, codigos) {
      pararDeObservar(socket);
      const inscritos = new Set();
      for (const bruto of codigos ?? []) {
        const room = String(bruto ?? "").toUpperCase().slice(0, 8);
        if (!room || !salas.salasExistentes().includes(room)) continue;
        if (!podeAcessar(socket, room)) continue;
        inscritos.add(room);
        if (!observadores.has(room)) observadores.set(room, new Set());
        observadores.get(room).add(socket);
      }
      observando.set(socket, inscritos);
      return [...inscritos];
    },

    pararDeObservar,

    /** Histórico de um canal por código (o bot pede sem entrar na sala). */
    async historicoDe(socket, codigo, { antesDe = null } = {}) {
      const room = String(codigo ?? "").toUpperCase().slice(0, 8);
      if (!room || !salas.salasExistentes().includes(room))
        return { erro: "Sala não encontrada." };
      if (!podeAcessar(socket, room)) return { erro: "Sem acesso a esta sala." };
      const { linhas, temMais } = await repositorio.listar(room, {
        antesDe: Number(antesDe) || null,
        limite: TAMANHO_DA_PAGINA,
      });
      return {
        sala: room,
        mensagens: linhas.reverse().map(paraCliente),
        temMais,
      };
    },

    /**
     * Um arquivo já gravado vira item da sala de quem enviou. Devolve null
     * quando a sala não aceita mais mensagens dessa pessoa (permissão mudou
     * no meio do upload): quem chama responde 403 e apaga o arquivo.
     */
    publicarArquivo(socket, campos) {
      return this.publicarArquivoEm(socket, salaDoChat(socket), campos);
    },

    /**
     * Arquivo (ou áudio de voz) num canal por código — o caminho do bot, que não
     * tem "sala aberta na tela". A permissão é a mesma da tela.
     */
    publicarArquivoEm(socket, room, { arquivoId, nome, mime, tamanho, tipo, idLocal = null }) {
      if (!room || !podeConversar(socket, room)) return null;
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
        room,
      );
    },

    /** A mesma pergunta de `podeConversar`, por código (usada antes do upload). */
    podeConversarEm: (socket, room) => Boolean(room) && podeConversar(socket, room),

    /** O HTTP usa isto antes de aceitar o corpo: não vale subir o que será recusado. */
    podeConversar: (socket) => {
      const room = salaDoChat(socket);
      return Boolean(room) && podeConversar(socket, room);
    },

    async excluir(socket, id) {
      return this.apagarEm(socket, salaDoChat(socket), id);
    },

    /**
     * Apaga um item de um canal por código — o caminho do bot, que não tem
     * "sala aberta na tela". A regra de dono é a mesma: conta manda, nome é o
     * desempate de quem não tem conta (visitante) e das mensagens antigas.
     */
    async apagarEm(socket, codigo, id) {
      const room = String(codigo ?? "").toUpperCase().slice(0, 8) || null;
      const linha = room && (await repositorio.obter(String(id ?? "")));
      // Item de outra sala ou já apagado: não confirma que existe.
      if (!linha || linha.sala !== room || linha.excluida_em)
        return recusar(socket, "Mensagem não encontrada.");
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
      paraSala(room, {
        type: "chat:excluida",
        sala: room,
        mensagem: paraCliente({ ...linha, excluida_em: excluidaEm }),
      });
      return { id: linha.id };
    },

    async fixar(socket, id, pin) {
      const room = salaDoChat(socket);
      const linha = room && (await repositorio.obter(String(id ?? "")));
      // Item de outra sala é como item inexistente: nem confirma que existe.
      if (!linha || linha.sala !== room) return recusar(socket, "Mensagem não encontrada.");
      if (!podeFixar(socket))
        return recusar(socket, "Só quem modera pode fixar mensagens.");
      const fixadaEm = pin ? agora() : null;
      const fixadaPor = pin ? socket.name : null;
      await repositorio.definirFixacao(linha.id, fixadaEm, fixadaPor);
      paraSala(room, {
        type: "chat:fixacao",
        sala: room,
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
      for (const quem of observadores.get(codigo) ?? [])
        observando.get(quem)?.delete(codigo);
      observadores.delete(codigo);
      await apagarArquivosDe(await repositorio.apagarDaSala(codigo));
    },

    /** Itens vencidos e não fixados somem, com seus arquivos. */
    async limpar() {
      if (!dias) return;
      const vencidas = await repositorio.apagarVencidas(agora() - dias * 86_400_000);
      await apagarArquivosDe(vencidas);
      const porSala = Map.groupBy(vencidas, (linha) => linha.sala);
      for (const [sala, linhas] of porSala)
        paraSala(sala, {
          type: "chat:removidas",
          sala,
          ids: linhas.map((l) => l.id),
        });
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
      for (let start = 0; start < guardados.length; start += 500) {
        const lote = guardados.slice(start, start + 500);
        const usados = await repositorio.arquivosReferenciados(lote);
        await Promise.all(lote.filter((id) => !usados.has(id)).map((id) => armazenamento.apagar(id)));
      }
    },
  };
}
