// Chat rules: who can read and write, what stays, what expires, and who is
// notified. It knows nothing about WebSocket, HTTP, or the database underneath —
// only the interfaces it receives.
import { randomUUID } from "node:crypto";

const TAMANHO_DA_PAGINA = 100;
const MAXIMO_DE_CARACTERES = 4000;
// Download URL lifetime. History is resent with fresh signatures every time
// someone joins the room, so this only needs to cover a long session.
const VALIDADE_DA_URL = 7 * 24 * 60 * 60 * 1000;
// Acceptable burst per person: 10 messages every 10 s.
const RAJADA = { capacidade: 10, recargaMs: 1000 };

// Links outside ```code```; YouTube has its own player on the client.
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
 *   who fetches a link preview (preview.js); null disables previews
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
  // Per-room permissions: who can read/enter and who can write. In local mode
  // both are always true; in published mode the server answers, since it knows
  // the @all exceptions, roles, and accounts.
  podeAcessar = () => true,
  podeConversar = () => true,
  /*
   * Who was mentioned in a text message. Chat knows neither accounts nor
   * presence: it only hands `{ id, sala, texto, autor, autorConta }` to whoever
   * can resolve that (the server). `null` disables mention notices.
   */
  mencionar = null,
  agora = Date.now,
}) {
  const baldes = new WeakMap();

  const paraCliente = (linha) => {
    // A bot is not an account: the flag is stored on the item, and the client
    // uses it for the badge.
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

  // Who can read a room's chat without being in it (read-only, passwordless rooms).
  const espectadores = new Map();
  const espiando = new WeakMap();
  // Who receives channel chat by subscription — this is how a bot hears rooms
  // the panel has allowed. Unlike `espiando`, several rooms per socket are
  // involved, and none of them becomes a write target.
  const observadores = new Map();
  const observando = new WeakMap();

  /**
   * Who receives what happens in a room: members, read-only spectators, and
   * subscribers.
   */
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
   * The room the person is writing in: **the one they opened** (the text room in
   * the center, or another room's chat in the drawer), because that is what is on
   * screen; without that, the room they are in. It used to be the opposite —
   * someone in a call who opened another room's chat wrote in their own, and the
   * message appeared in the wrong place.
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
      // The account that owns the message does not change when the nickname changes.
      autor_conta: socket.conta?.id ?? socket.user?.id ?? null,
      // Bot has no account: the flag is recorded for the badge on the client.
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
        // The room goes in the envelope: a subscriber (the bot) receives several
        // channels and needs to know which room each message belongs to.
        sala: linha.sala,
        mensagem: message,
        // Only the sender recognizes the local ID, to replace the "sending" state.
        ...(quem === socket && idLocal ? { idLocal } : {}),
      });
    // Mentions also notify outside the room (another call, or none), so they do
    // not go through the recipient list: the server resolves them.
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

  /** Rules for a text posted in a room — the same for the screen and the bot. */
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
    // The preview comes later, without holding back the message: searching for a page takes
    // time, and the conversation doesn't wait.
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
     * `salaPedida` only applies to someone spying on that room; without it, this
     * is the chat of the room the person is in — and someone who just joined is
     * no longer a spectator.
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
      // Only the first page includes pinned items; later pages are just scrolling.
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
     * Starts reading a room's chat without joining. Passwordless rooms only;
     * read-only. `senhaConferida` is used by the text room, whose password the
     * server has already validated before opening the channel.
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

    /**
     * Socket closed: removes it from the recipient list (reading and subscription).
     */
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
     * Writes to a chosen channel without going through the "room open on screen"
     * path. This is the bot path (`POST /api/bots/channels/:code/messages` and
     * the gateway's `mensagem` action): the caller checks the channel scope.
     */
    async enviarTextoEm(socket, codigo, text) {
      const room = String(codigo ?? "").toUpperCase().slice(0, 8);
      if (!room || !salas.salasExistentes().includes(room))
        return recusar(socket, "Sala não encontrada.");
      return enviarTextoNaSala(socket, room, text, null);
    },

    /**
     * Read subscription across several channels — the bot listens to channels the
     * panel has allowed without joining any. Returns those that exist and are
     * accessible.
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

    /**
     * History of a channel by code (the bot requests it without entering the room).
     */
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
     * An already stored file becomes an item in the sender's room. Returns null
     * when the room no longer accepts messages from that person (permission
     * changed during the upload): the caller responds 403 and deletes the file.
     */
    publicarArquivo(socket, campos) {
      return this.publicarArquivoEm(socket, salaDoChat(socket), campos);
    },

    /**
     * File (or voice audio) in a channel by code — the bot path, which has no
     * "room open on screen". The permission is the same as on screen.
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

    /**
     * The same question as `podeConversar`, by code (used before upload).
     */
    podeConversarEm: (socket, room) => Boolean(room) && podeConversar(socket, room),

    /**
     * HTTP calls this before accepting the body: there is no point uploading
     * something that will be refused.
     */
    podeConversar: (socket) => {
      const room = salaDoChat(socket);
      return Boolean(room) && podeConversar(socket, room);
    },

    async excluir(socket, id) {
      return this.apagarEm(socket, salaDoChat(socket), id);
    },

    /**
     * Deletes an item from a channel by code — the bot path, which has no
     * "room open on screen". The owner rule is the same: the account decides,
     * and the name breaks ties for accounts that do not exist (guests) and old
     * messages.
     */
    async apagarEm(socket, codigo, id) {
      const room = String(codigo ?? "").toUpperCase().slice(0, 8) || null;
      const linha = room && (await repositorio.obter(String(id ?? "")));
      // Item from another room or already deleted: does not confirm that it exists.
      if (!linha || linha.sala !== room || linha.excluida_em)
        return recusar(socket, "Mensagem não encontrada.");
      const minhaConta = socket.conta?.id ?? socket.user?.id ?? null;
      const minha = linha.autor_conta
        ? linha.autor_conta === minhaConta
        : linha.autor === socket.name;
      if (!minha && !podeModerar(socket))
        return recusar(socket, "Só quem enviou pode excluir esta mensagem.");
      const excluidaEm = agora();
      // First remove the database reference: if storage fails, orphan cleanup
      // deletes the file later; the file is never left accessible.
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
      // An item from another room is treated as nonexistent: it does not even
      // confirm that it exists.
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

    /**
     * Who can download a file: only whoever has the signed URL.
     */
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

    /**
     * Expired, unpinned items disappear along with their files.
     */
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
     * On startup: created rooms do not survive a restart, and neither does their
     * chat. Then the reverse path — a stored file that no item references
     * (database swapped, crash between writing the file and the item). Normal
     * cleanup starts from the database and would never see those.
     */
    async limparOrfas() {
      await apagarArquivosDe(await repositorio.apagarForaDe(salas.salasExistentes()));
      const guardados = [];
      for await (const id of armazenamento.listar()) guardados.push(id);
      // In batches: a list of thousands of ids in a single query exceeds SQLite's
      // parameter limits.
      for (let start = 0; start < guardados.length; start += 500) {
        const lote = guardados.slice(start, start + 500);
        const usados = await repositorio.arquivosReferenciados(lote);
        await Promise.all(lote.filter((id) => !usados.has(id)).map((id) => armazenamento.apagar(id)));
      }
    },
  };
}
