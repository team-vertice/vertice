// Painel global de efeitos sonoros (soundboard). Um efeito é um ícone, um texto
// e um áudio curto (até 10 s). A lista é de todo o servidor, não de uma sala, e
// fica no banco — o mesmo do chat (SQLite ou Postgres), em tabelas `efeitos_*`.
//
// O áudio mora na própria linha, em base64: são dezenas de KB, e assim não há um
// segundo lugar (disco/S3) para manter em sincronia com o banco.
//
// Do servidor este módulo conhece só a porta `portaDasSalas` do chat, mais
// `todos()` (sockets com nome) para anunciar mudanças da lista.
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { abrirBanco } from "../chat/banco.js";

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

const publico = (l) => ({
  id: l.id,
  texto: l.texto,
  icone: l.icone,
  autor: l.autor,
  mime: l.mime,
  criadoEm: Number(l.criado_em),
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
 */
export async function criarEfeitos({
  salas,
  todos,
  dados,
  databaseUrl,
  arquivoDoBanco = join(dados, "efeitos.sqlite"),
  agora = Date.now,
}) {
  await mkdir(dados, { recursive: true });
  const db = await abrirBanco({
    url: databaseUrl,
    arquivo: arquivoDoBanco,
    migracoes,
    prefixo: "efeitos",
  });

  const colunas = ["id", "texto", "icone", "autor", "mime", "criado_em"];
  const listar = async () =>
    (await db.selectFrom("efeitos").select(colunas).orderBy("criado_em", "asc").execute()).map(publico);

  const anunciar = (mensagem) => {
    for (const socket of todos()) salas.enviar(socket, mensagem);
  };

  async function receber(pedido, resposta) {
    const token = /^Bearer (.+)$/.exec(pedido.headers.authorization ?? "")?.[1];
    const socket = token ? salas.socketPorToken(token) : null;
    if (!socket?.name) return responder(resposta, 401, { erro: "Entre para criar efeitos." });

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
      .selectFrom("efeitos")
      .select((e) => e.fn.countAll().as("n"))
      .executeTakeFirst();
    if (Number(n) >= MAX_EFEITOS)
      return responder(resposta, 409, { erro: "O painel está cheio; remova algum efeito." });

    const linha = {
      id: randomUUID(),
      texto,
      icone,
      autor: socket.name,
      mime,
      audio: audio.toString("base64"),
      criado_em: agora(),
    };
    await db.insertInto("efeitos").values(linha).execute();
    const efeito = publico(linha);
    anunciar({ type: "efeito:novo", efeito });
    responder(resposta, 201, { efeito });
  }

  async function entregar(id, resposta) {
    const linha = await db.selectFrom("efeitos").select(["mime", "audio"]).where("id", "=", id).executeTakeFirst();
    if (!linha) return responder(resposta, 404, { erro: "Efeito não existe mais." });
    const bytes = Buffer.from(linha.audio, "base64");
    resposta.writeHead(200, {
      ...CORS,
      "Content-Type": linha.mime,
      "Content-Length": bytes.length,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
      "Cache-Control": "private, max-age=86400",
    });
    resposta.end(bytes);
  }

  return {
    /** Mensagem `efeito:*` do WebSocket. */
    async aoMensagem(socket, mensagem) {
      if (mensagem.type === "efeito:listar") {
        salas.enviar(socket, { type: "efeito:lista", efeitos: await listar() });
      } else if (mensagem.type === "efeito:remover") {
        const id = String(mensagem.id ?? "");
        if (!UUID.test(id)) return;
        const { numDeletedRows } = await db.deleteFrom("efeitos").where("id", "=", id).executeTakeFirst();
        if (Number(numDeletedRows) > 0) anunciar({ type: "efeito:removido", id });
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
          .selectFrom("efeitos")
          .select(["id", "icone", "texto"])
          .where("id", "=", id)
          .executeTakeFirst();
        if (!linha) return;
        // Toda a sala, quem apertou inclusive.
        for (const membro of salas.membros(sala))
          salas.enviar(membro, { type: "efeito:tocou", from: socket.id, ...linha });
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
    encerrar: () => db.destroy(),
  };
}
