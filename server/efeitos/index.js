// Painel global de efeitos sonoros (soundboard). Um efeito é um ícone, um texto
// e um áudio curto (até 10 s). A lista é de todo o servidor, não de uma sala, e
// fica no banco — o mesmo do chat (SQLite ou Postgres), em tabelas `efeitos_*`.
//
// O áudio mora no MinIO (ou onde o `armazenamento` apontar) e a linha guarda só o
// `arquivo_id`. Sem armazenamento, ele fica na própria linha, em base64. Linhas
// antigas, com o áudio no banco, sobem para o armazenamento na partida.
//
// Do servidor este módulo conhece só a porta `portaDasSalas` do chat, mais
// `todos()` (sockets com nome) para anunciar mudanças da lista.
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { pipeline } from "node:stream/promises";
import { abrirBanco } from "../chat/banco.js";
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
  // Id do áudio no armazenamento; nulo enquanto ele ainda está na coluna `audio`.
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

// Imagem como ícone: só formatos que o navegador desenha sem executar nada (SVG
// fica de fora: é XML com script).
const IMAGEM = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;

/** Emoji/texto curto ou imagem pequena; qualquer outra coisa vira "". */
function iconeValido(bruto) {
  const valor = String(bruto ?? "").trim();
  if (valor.startsWith("data:")) return valor.length <= MAX_IMAGEM && IMAGEM.test(valor) ? valor : "";
  return limpar(valor, MAX_ICONE);
}

function responder(resposta, status, corpo) {
  resposta.writeHead(status, { ...CORS, "Content-Type": "application/json; charset=utf-8" });
  resposta.end(JSON.stringify(corpo));
}

/** Lê o corpo inteiro, recusando quem passar do limite sem segurar o excesso. */
function lerCorpo(pedido, limite) {
  return new Promise((ok, falha) => {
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
    pedido.on("error", falha);
  });
}

/**
 * @param {object} opcoes
 * @param {object} opcoes.salas  a porta do chat (`salaDe`, `membros`, `enviar`, `socketPorToken`)
 * @param {Function} opcoes.todos devolve os sockets identificados
 * @param {string} opcoes.dados  pasta do SQLite
 * @param {object} [opcoes.armazenamento] salvar/abrir/apagar (MinIO); sem ele o áudio fica no banco
 */
export async function criarEfeitos({
  salas,
  todos,
  dados,
  databaseUrl,
  armazenamento = null,
  arquivoDoBanco = join(dados, "efeitos.sqlite"),
  podeRemover = () => true,
  // Criar efeito exige permissão no modo servidor; no modo local qualquer um
  // cria, como sempre foi.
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
  const listar = async () =>
    (await db.selectFrom("effects").select(colunas).orderBy("created_at", "asc").execute()).map(publico);

  /** Sobe para o armazenamento o áudio que ainda está no banco, uma linha por vez. */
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
      // Só esvazia a coluna depois de ler de volta o que foi guardado.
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
    if (migrados) console.log(`[efeitos] ${migrados} áudio(s) migrado(s) para o armazenamento`);
    return migrados;
  }
  // Em segundo plano: o painel já funciona (cada linha troca de lugar de uma vez).
  const migracaoDosAudios = migrarAudios().catch((erro) => {
    console.error("[efeitos] migração dos áudios falhou; segue lendo do banco:", erro.message);
    return 0;
  });

  const anunciar = (mensagem) => {
    for (const socket of todos()) salas.enviar(socket, mensagem);
  };

  async function receber(pedido, resposta) {
    const token = /^Bearer (.+)$/.exec(pedido.headers.authorization ?? "")?.[1];
    const socket = token ? await salas.socketPorToken(token) : null;
    if (!socket?.name) return responder(resposta, 401, { erro: "Entre para criar efeitos." });
    if (!podeAdicionar(socket)) {
      pedido.resume();
      return responder(resposta, 403, { erro: "Você não tem permissão para adicionar efeitos." });
    }

    // JSON com o áudio em base64: o ícone pode ser uma imagem, que não cabe em
    // cabeçalho HTTP. 4/3 do áudio, mais o ícone e uma folga.
    const limiteDoCorpo = Math.ceil((MAX_BYTES * 4) / 3) + MAX_IMAGEM + 4096;
    if (Number(pedido.headers["content-length"]) > limiteDoCorpo) {
      responder(resposta, 413, { erro: "Áudio grande demais." });
      pedido.resume();
      return;
    }
    const bruto = await lerCorpo(pedido, limiteDoCorpo);
    if (!bruto) return responder(resposta, 413, { erro: "Áudio grande demais." });

    let dados;
    try {
      dados = JSON.parse(bruto.toString("utf8"));
    } catch {
      return responder(resposta, 400, { erro: "Pedido inválido." });
    }
    const mime = String(dados.mime ?? "").split(";")[0].trim().toLowerCase();
    const texto = limpar(dados.texto, MAX_TEXTO);
    const icone = iconeValido(dados.icone);
    const audio = Buffer.from(String(dados.audio ?? ""), "base64");
    if (!MIME.test(mime) || !audio.length)
      return responder(resposta, 415, { erro: "Envie um arquivo de áudio." });
    if (audio.length > MAX_BYTES) return responder(resposta, 413, { erro: "Áudio grande demais." });
    if (!texto || !icone)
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
        console.error("[efeitos] não consegui guardar o áudio:", erro.message);
        return responder(resposta, 503, { erro: "Não consegui guardar o áudio; tente de novo." });
      }
    }
    const linha = {
      id: randomUUID(),
      text: texto,
      icon: icone,
      author: socket.name,
      mime,
      audio: arquivoId ? "" : audio.toString("base64"),
      file_id: arquivoId,
      created_at: agora(),
    };
    try {
      await db.insertInto("effects").values(linha).execute();
    } catch (erro) {
      // Sem a linha, o objeto ficaria sem dono.
      if (arquivoId) await armazenamento.apagar(arquivoId).catch(() => {});
      throw erro;
    }
    const efeito = publico(linha);
    anunciar({ type: "efeito:novo", efeito });
    responder(resposta, 201, { efeito });
  }

  async function entregar(id, resposta) {
    const linha = await db
      .selectFrom("effects")
      .select(["mime", "audio", "file_id"])
      .where("id", "=", id)
      .executeTakeFirst();
    if (!linha) return responder(resposta, 404, { erro: "Efeito não existe mais." });
    const cabecalhos = (tamanho) => ({
      ...CORS,
      "Content-Type": linha.mime,
      "Content-Length": tamanho,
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
    /** Mensagem `efeito:*` do WebSocket. */
    async aoMensagem(socket, mensagem) {
      if (mensagem.type === "efeito:listar") {
        salas.enviar(socket, { type: "efeito:lista", efeitos: await listar() });
      } else if (mensagem.type === "efeito:remover") {
        if (!podeRemover(socket)) {
          salas.enviar(socket, {
            type: "error",
            message: "Você não tem permissão para isso.",
          });
          return;
        }
        const id = String(mensagem.id ?? "");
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
            await armazenamento.apagar(linha.file_id).catch((erro) =>
              console.warn("[efeitos] objeto não apagado:", erro.message),
            );
          anunciar({ type: "efeito:removido", id });
        }
      } else if (mensagem.type === "efeito:tocar") {
        const id = String(mensagem.id ?? "");
        const sala = salas.salaDe(socket);
        if (!sala || !UUID.test(id)) return;
        // Quem está surdo não usa os efeitos.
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
        // Toda a sala, quem apertou inclusive.
        for (const membro of salas.membros(sala))
          salas.enviar(membro, {
            type: "efeito:tocou",
            from: socket.id,
            id: linha.id,
            icone: linha.icon,
            texto: linha.text,
          });
      }
    },

    /** Pedido HTTP; false se não é dos efeitos. */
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

    listar,
    /** Resolve quando os áudios antigos terminam de subir (para os testes). */
    migracaoDosAudios,
    encerrar: async () => {
      await migracaoDosAudios;
      await db.destroy();
    },
  };
}
