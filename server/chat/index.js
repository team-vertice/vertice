// Chat by room. Single point of entry: the server mounts it with `criarChat` and talks to it only
// through these hooks — messages `chat:*`, routes `/chat/` and the room removed notice. From
// the server, chat only knows port `salas`:
//
// salaDe(socket) → code of the room the socket is in, or null
//   membros(codigo)         → sockets in that room
//   enviar(socket, msg)     → sends a message to a socket
// socketPorToken(token) → the socket that owns the session token, or null
// salasExistentes() → codes of rooms that exist now
// salaProtegida(code) → does the room have a password? (rooms with a password cannot be spied
// on)
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { ArquivoGrandeDemais, criarArmazenamentoEmDisco } from "./armazenamento.js";
import { criarArmazenamentoS3 } from "./armazenamento-s3.js";
import { nomeSeguro, tipoDoArquivo } from "./http.js";
import { criarAssinador } from "./assinatura.js";
import { abrirBanco } from "./banco.js";
import { criarRotasDeArquivo } from "./http.js";
import { criarRepositorio } from "./repositorio.js";
import { criarServicoDeChat } from "./servico.js";

const UMA_HORA = 60 * 60 * 1000;

/**
 * @param {object} opcoes
 * @param {object} opcoes.salas         the port described above
 * @param {string} opcoes.dados         SQLite and files folder
 * @param {string} [opcoes.databaseUrl] Postgres; without it, SQLite
 * @param {string} [opcoes.arquivoDoBanco] SQLite path (":memory:" in tests)
 * @param {number|null} [opcoes.dias]   validity of unpinned items; null = permanent
 * @param {number} [opcoes.maxMb]       limit per file
 * @param {object} [opcoes.s3]          { endpoint, bucket, usuario, senha }: files
 *                                      on a MinIO/S3 instead of the `dados` folder
 * @param {Function|null} [opcoes.buscarPrevia] link preview (previa.js); null disables
 */
export async function criarChat({
  salas,
  dados,
  databaseUrl,
  arquivoDoBanco = join(dados, "chat.sqlite"),
  dias = null,
  maxMb = 100,
  s3,
  buscarPrevia = null,
  podeModerar = () => false,
  podeFixar = () => true,
  podeAcessar = () => true,
  podeConversar = () => true,
  mencionar = null,
  agora = Date.now,
}) {
  // SQLite does not create the file folder itself.
  await mkdir(dados, { recursive: true });
  const db = await abrirBanco({ url: databaseUrl, arquivo: arquivoDoBanco });
  const armazenamento = s3?.endpoint
    ? criarArmazenamentoS3(s3)
    : criarArmazenamentoEmDisco(dados);
  const assinador = criarAssinador({ agora });
  const servico = criarServicoDeChat({
    repositorio: criarRepositorio(db),
    armazenamento,
    assinador,
    salas,
    dias,
    buscarPrevia,
    podeModerar,
    podeFixar,
    podeAcessar,
    podeConversar,
    mencionar,
    agora,
  });
  const rotas = criarRotasDeArquivo({
    servico,
    armazenamento,
    assinador,
    salas,
    maxBytes: maxMb * 1024 * 1024,
  });

  const failed = (error) => console.error("[chat]", error);
  await servico.limparOrfas();
  await servico.limpar();
  const faxina = dias ? setInterval(() => servico.limpar().catch(failed), UMA_HORA) : null;
  faxina?.unref();

  return {
    /** Trata uma mensagem `chat:*` do WebSocket. */
    async aoMensagem(socket, message) {
      try {
        if (message.type === "chat:historico")
          await servico.historico(
            socket,
            message.antesDe,
            typeof message.sala === "string" ? message.sala.toUpperCase().slice(0, 8) : undefined,
          );
        else if (message.type === "chat:espiar") await servico.espiar(socket, message.sala);
        else if (message.type === "chat:parar-de-espiar") servico.pararDeEspiar(socket);
        else if (message.type === "chat:enviar")
          await servico.enviarTexto(socket, message.texto, message.idLocal);
        else if (message.type === "chat:fixar")
          await servico.fixar(socket, message.id, Boolean(message.fixar));
        else if (message.type === "chat:apagar") await servico.excluir(socket, message.id);
      } catch (erro) {
        failed(erro);
        salas.enviar(socket, { type: "chat:erro", message: "O chat falhou; tente de novo." });
      }
    },

    /**
     * Handles a request HTTP; returns false if he is not from the chat.
     */
    async aoHttp(pedido, resposta) {
      try {
        return await rotas(pedido, resposta);
      } catch (erro) {
        failed(erro);
        if (!resposta.headersSent) resposta.writeHead(500).end();
        else resposta.destroy();
        return true;
      }
    },

    /**
     * Opens the reading of a text room (the password has already been checked).
     */
    abrirLeitura: (socket, codigo) =>
      servico.espiar(socket, codigo, { senhaConferida: true }),

    // ---- bots hooks (server/bots/): read multiple channels, write to one
    // chosen channel and receive the history without entering the room. The bot passes a
    // virtual socket with synthetic `name` and `conta`; Nothing here knows that.
    observar: (socket, codigos) => servico.observar(socket, codigos),
    pararDeObservar: (socket) => servico.pararDeObservar(socket),
    enviarTextoEm: (socket, codigo, text) =>
      servico.enviarTextoEm(socket, codigo, text),
    historicoDe: (socket, codigo, opcoes) =>
      servico.historicoDe(socket, codigo, opcoes),
    apagarEm: (socket, codigo, id) => servico.apagarEm(socket, codigo, id),

    /**
     * Audio (or any file) published to a channel by code — this is how
     * the bot sends a voice message. The body arrives raw (`fluxo`), as in
     * chat upload: no multipart and no holding the file in memory.
     * Returns `{ mensagem }` or `{ erro, status }`.
     */
    async enviarArquivoEm(socket, codigo, { fluxo, nome, mime, tipo = "arquivo" }) {
      const room = String(codigo ?? "").toUpperCase().slice(0, 8);
      if (!room || !salas.salasExistentes().includes(room))
        return { erro: "Sala não encontrada.", status: 404 };
      if (!servico.podeConversarEm(socket, room))
        return { erro: "O bot não pode enviar arquivos nesta sala.", status: 403 };
      let gravado;
      try {
        gravado = await armazenamento.salvar(fluxo, maxMb * 1024 * 1024);
      } catch (erro) {
        if (erro instanceof ArquivoGrandeDemais)
          return { erro: `Arquivo maior que ${maxMb} MB.`, status: 413 };
        throw erro;
      }
      const nomeLimpo = nomeSeguro(nome || "arquivo");
      const message = await servico.publicarArquivoEm(socket, room, {
        arquivoId: gravado.id,
        nome: nomeLimpo,
        mime: tipoDoArquivo(mime, nomeLimpo),
        tamanho: gravado.tamanho,
        tipo: tipo === "voz" ? "voz" : "arquivo",
      });
      // Permission taken mid-upload: the file is not orphaned or leaked.
      if (!message) {
        await armazenamento.apagar(gravado.id);
        return { erro: "O bot não pode enviar arquivos nesta sala.", status: 403 };
      }
      return { mensagem: message };
    },

    /**
     * The socket has entered a room: reading from outside ends. Without this, the room
     * opened before would continue to be the write target after the switch.
     */
    aoEntrar: (socket) => servico.pararDeEspiar(socket),

    /**
     * The socket closed: it disappears from the list of those who read it from outside.
     */
    aoDesconectar: (socket) => servico.aoDesconectar(socket),

    aoSalaRemovida: (codigo) => servico.aoSalaRemovida(codigo).catch(failed),

    limpar: () => servico.limpar(),
    limparOrfas: () => servico.limparOrfas(),

    async encerrar() {
      if (faxina) clearInterval(faxina);
      await db.destroy();
    },
  };
}
