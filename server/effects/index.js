// Global soundboard panel. An effect is an icon, a text
// and a short audio clip (up to 10 s). The list is server-wide, not per room, and
// lives in the database — the same one as chat (SQLite or Postgres), in `efeitos_*` tables.
//
// The audio lives in MinIO (or wherever `armazenamento` points) and the row stores only the
// `arquivo_id`. Without storage, it stays in the row itself, as base64. Old
// rows, with audio in the database, move up to storage on startup.
//
// On the server side this module knows only the chat's `portaDasSalas` port, plus
// `todos()` (named sockets) to announce list changes.
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { pipeline } from "node:stream/promises";
import { abrirBanco } from "../chat/database.js";
import { migracaoEnglishSchema } from "./migration-english.js";

const MAX_BYTES = 1024 * 1024;
const MAX_EFEITOS = 200;
const MAX_TEXTO = 40;
const MAX_ICONE = 16;
const MAX_IMAGEM = 32 * 1024;
const ESPERA_DO_TOQUE_MS = 1000;
const MIME = /^audio\/[a-z0-9][a-z0-9.+-]*$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type",
};

export const migracoes = {
  "001_efeitos": {
    async up(db) {
      await db.schema
        .createTable("efeitos")
        .addColumn("id", "text", (c) => c.primaryKey())
        .addColumn("texto", "text", (c) => c.notNull())
        .addColumn("icone", "text", (c) => c.notNull())
        .addColumn("autor", "text", (c) => c.notNull())
        .addColumn("mime", "text", (c) => c.notNull())
        .addColumn("audio", "text", (c) => c.notNull())
        .addColumn("criado_em", "bigint", (c) => c.notNull())
        .execute();
    },
    async down(db) {
      await db.schema.dropTable("efeitos").execute();
    },
  },
};

migracoes["002_efeitos_arquivo"] = {
  // Audio id in storage; null while it is still in the `audio` column.
  async up(db) {
    await db.schema.alterTable("efeitos").addColumn("arquivo_id", "text").execute();
  },
  async down(db) {
    await db.schema.alterTable("efeitos").dropColumn("arquivo_id").execute();
  },
};

migracoes["003_english_schema"] = migracaoEnglishSchema;

const publico = (l) => ({
  id: l.id,
  texto: l.text,
  icone: l.icon,
  autor: l.author,
  mime: l.mime,
  criadoEm: Number(l.created_at),
});

function limpar(bruto, max) {
  return String(bruto ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max);
}

// Image as icon: only formats the browser draws without executing anything (SVG
// is out: it is XML with script).
const IMAGEM = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;

/** Emoji/short text or a small image; anything else becomes "". */
function iconeValido(bruto) {
  const value = String(bruto ?? "").trim();
  if (value.startsWith("data:")) return value.length <= MAX_IMAGEM && IMAGEM.test(value) ? value : "";
  return limpar(value, MAX_ICONE);
}

function responder(resposta, status, body) {
  resposta.writeHead(status, { ...CORS, "Content-Type": "application/json; charset=utf-8" });
  resposta.end(JSON.stringify(body));
}

/** Reads the whole body, rejecting anyone over the limit without buffering the excess. */
function lerCorpo(pedido, limite) {
  return new Promise((ok, failure) => {
    const pedacos = [];
    let total = 0;
    pedido.on("data", (p) => {
      total += p.length;
      if (total > limite) {
        pedacos.length = 0;
        pedido.pause();
        ok(null);
        return;
      }
      pedacos.push(p);
    });
    pedido.on("end", () => ok(Buffer.concat(pedacos)));
    pedido.on("error", failure);
  });
}

/**
 * @param {object} opcoes
 * @param {object} opcoes.salas  the chat port (`salaDe`, `membros`, `enviar`, `socketPorToken`)
 * @param {Function} opcoes.todos returns the identified sockets
 * @param {string} opcoes.dados  SQLite folder
 * @param {object} [opcoes.armazenamento] save/open/delete (MinIO); without it the audio stays in the database
 */
export async function criarEfeitos({
  salas,
  todos,
  dados,
  databaseUrl,
  armazenamento = null,
  arquivoDoBanco = join(dados, "efeitos.sqlite"),
  podeRemover = () => true,
  // Creating an effect requires permission in server mode; in local mode anyone
  // can create one, as it has always been.
  podeAdicionar = () => true,
  agora = Date.now,
}) {
  await mkdir(dados, { recursive: true });
  const db = await abrirBanco({
    url: databaseUrl,
    arquivo: arquivoDoBanco,
    migracoes,
    prefixo: "efeitos",
  });

  const colunas = ["id", "text", "icon", "author", "mime", "created_at"];
  const list = async () =>
    (await db.selectFrom("effects").select(colunas).orderBy("created_at", "asc").execute()).map(publico);

  /** Moves audio that is still in the database up to storage, one row at a time. */
  async function migrarAudios() {
    if (!armazenamento) return 0;
    const pendentes = await db
      .selectFrom("effects")
      .select(["id", "audio"])
      .where("file_id", "is", null)
      .where("audio", "!=", "")
      .execute();
    let migrados = 0;
    for (const { id, audio } of pendentes) {
      const bytes = Buffer.from(audio, "base64");
      const { id: arquivoId } = await armazenamento.salvar(Readable.from([bytes]), MAX_BYTES, bytes.length);
      // Only clears the column after reading back what was stored.
      const lido = await buffer((await armazenamento.abrir(arquivoId)).fluxo);
      if (!lido.equals(bytes)) {
        await armazenamento.apagar(arquivoId);
        throw new Error(`efeito ${id}: o armazenamento devolveu bytes diferentes`);
      }
      await db
        .updateTable("effects")
        .set({ file_id: arquivoId, audio: "" })
        .where("id", "=", id)
        .execute();
      migrados += 1;
    }
    if (migrados) console.log(`[effects] ${migrados} audio file(s) migrated to storage`);
    return migrados;
  }
  // In the background: the panel already works (each row switches location at once).
  const migracaoDosAudios = migrarAudios().catch((error) => {
    console.error("[effects] audio migration failed; continuing to read from the database:", error.message);
    return 0;
  });

  const anunciar = (message) => {
    for (const socket of todos()) salas.enviar(socket, message);
  };

  async function receber(pedido, resposta) {
    const token = /^Bearer (.+)$/.exec(pedido.headers.authorization ?? "")?.[1];
    const socket = token ? await salas.socketPorToken(token) : null;
    if (!socket?.name) return responder(resposta, 401, { erro: "Entre para criar efeitos." });
    if (!podeAdicionar(socket)) {
      pedido.resume();
      return responder(resposta, 403, { erro: "Você não tem permissão para adicionar efeitos." });
    }

    // JSON with base64 audio: the icon can be an image, which does not fit in
    // an HTTP header. 4/3 of the audio, plus the icon and some slack.
    const limiteDoCorpo = Math.ceil((MAX_BYTES * 4) / 3) + MAX_IMAGEM + 4096;
    if (Number(pedido.headers["content-length"]) > limiteDoCorpo) {
      responder(resposta, 413, { erro: "Áudio grande demais." });
      pedido.resume();
      return;
    }
    const bruto = await lerCorpo(pedido, limiteDoCorpo);
    if (!bruto) return responder(resposta, 413, { erro: "Áudio grande demais." });

    let data;
    try {
      data = JSON.parse(bruto.toString("utf8"));
    } catch {
      return responder(resposta, 400, { erro: "Pedido inválido." });
    }
    const mime = String(data.mime ?? "").split(";")[0].trim().toLowerCase();
    const text = limpar(data.texto, MAX_TEXTO);
    const icon = iconeValido(data.icone);
    const audio = Buffer.from(String(data.audio ?? ""), "base64");
    if (!MIME.test(mime) || !audio.length)
      return responder(resposta, 415, { erro: "Envie um arquivo de áudio." });
    if (audio.length > MAX_BYTES) return responder(resposta, 413, { erro: "Áudio grande demais." });
    if (!text || !icon)
      return responder(resposta, 400, { erro: "Informe um ícone (emoji ou imagem) e um texto." });

    const { n } = await db
      .selectFrom("effects")
      .select((e) => e.fn.countAll().as("n"))
      .executeTakeFirst();
    if (Number(n) >= MAX_EFEITOS)
      return responder(resposta, 409, { erro: "O painel está cheio; remova algum efeito." });

    let arquivoId = null;
    if (armazenamento) {
      try {
        ({ id: arquivoId } = await armazenamento.salvar(Readable.from([audio]), MAX_BYTES, audio.length));
      } catch (erro) {
        console.error("[effects] could not save the audio:", erro.message);
        return responder(resposta, 503, { erro: "Não consegui guardar o áudio; tente de novo." });
      }
    }
    const linha = {
      id: randomUUID(),
      text: text,
      icon: icon,
      author: socket.name,
      mime,
      audio: arquivoId ? "" : audio.toString("base64"),
      file_id: arquivoId,
      created_at: agora(),
    };
    try {
      await db.insertInto("effects").values(linha).execute();
    } catch (erro) {
      // Without the row, the object would be left ownerless.
      if (arquivoId) await armazenamento.apagar(arquivoId).catch(() => {});
      throw erro;
    }
    const effect = publico(linha);
    anunciar({ type: "efeito:novo", efeito: effect });
    responder(resposta, 201, { efeito: effect });
  }

  async function entregar(id, resposta) {
    const linha = await db
      .selectFrom("effects")
      .select(["mime", "audio", "file_id"])
      .where("id", "=", id)
      .executeTakeFirst();
    if (!linha) return responder(resposta, 404, { erro: "Efeito não existe mais." });
    const cabecalhos = (size) => ({
      ...CORS,
      "Content-Type": linha.mime,
      "Content-Length": size,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
      "Cache-Control": "private, max-age=86400",
    });
    if (linha.file_id) {
      if (!armazenamento) return responder(resposta, 503, { erro: "O armazenamento dos efeitos não está configurado." });
      let aberto;
      try {
        aberto = await armazenamento.abrir(linha.file_id);
      } catch {
        return responder(resposta, 404, { erro: "Efeito não existe mais." });
      }
      resposta.writeHead(200, cabecalhos(aberto.tamanho));
      await pipeline(aberto.fluxo, resposta).catch(() => {});
      return;
    }
    const bytes = Buffer.from(linha.audio, "base64");
    resposta.writeHead(200, cabecalhos(bytes.length));
    resposta.end(bytes);
  }

  return {
    /** `efeito:*` WebSocket message. */
    async aoMensagem(socket, message) {
      if (message.type === "efeito:listar") {
        salas.enviar(socket, { type: "efeito:lista", efeitos: await list() });
      } else if (message.type === "efeito:remover") {
        if (!podeRemover(socket)) {
          salas.enviar(socket, {
            type: "error",
            message: "Você não tem permissão para isso.",
          });
          return;
        }
        const id = String(message.id ?? "");
        if (!UUID.test(id)) return;
        const linha = await db
          .selectFrom("effects")
          .select("file_id")
          .where("id", "=", id)
          .executeTakeFirst();
        const { numDeletedRows } = await db
          .deleteFrom("effects")
          .where("id", "=", id)
          .executeTakeFirst();
        if (Number(numDeletedRows) > 0) {
          if (linha?.file_id && armazenamento)
            await armazenamento.apagar(linha.file_id).catch((error) =>
              console.warn("[effects] object not deleted:", error.message),
            );
          anunciar({ type: "efeito:removido", id });
        }
      } else if (message.type === "efeito:tocar") {
        const id = String(message.id ?? "");
        const room = salas.salaDe(socket);
        if (!room || !UUID.test(id)) return;
        // Deafened users do not use effects.
        if (socket.presence?.deafened) return;
        const t = agora();
        if (t - (socket.ultimoEfeito ?? 0) < ESPERA_DO_TOQUE_MS) return;
        socket.ultimoEfeito = t;
        const linha = await db
          .selectFrom("effects")
          .select(["id", "icon", "text"])
          .where("id", "=", id)
          .executeTakeFirst();
        if (!linha) return;
        // The whole room, including the person who triggered it.
        for (const member of salas.membros(room))
          salas.enviar(member, {
            type: "efeito:tocou",
            from: socket.id,
            id: linha.id,
            icone: linha.icon,
            texto: linha.text,
          });
      }
    },

    /** HTTP request; false if it is not for effects. */
    async aoHttp(pedido, resposta) {
      const url = new URL(pedido.url, "http://local");
      if (url.pathname === "/efeitos") {
        if (pedido.method === "OPTIONS") {
          resposta.writeHead(204, CORS).end();
          return true;
        }
        if (pedido.method === "POST") {
          await receber(pedido, resposta);
          return true;
        }
      }
      const audio = /^\/efeitos\/([^/]+)$/.exec(url.pathname);
      if (audio && pedido.method === "GET") {
        if (!UUID.test(audio[1])) responder(resposta, 404, { erro: "Não encontrado." });
        else await entregar(audio[1], resposta);
        return true;
      }
      return false;
    },

    listar: list,
    /** Resolves when the old audio files finish uploading (for tests). */
    migracaoDosAudios,
    encerrar: async () => {
      await migracaoDosAudios;
      await db.destroy();
    },
  };
}
