// Uploading and downloading chat files. Files do not pass through WebSocket: 100 MB there
// would block the signaling of everyone behind them and force the server holding everything in
// memory.
import { ArquivoGrandeDemais } from "./armazenamento.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MIME = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/;

// Only what the browser shows without executing anything goes "inline". SVG is left out on
// purpose: it is XML scripted, and served from here would run in the app's origin.
const MOSTRAVEL = /^(image\/(png|jpeg|gif|webp|avif|bmp)|audio\/[a-z0-9.+-]+|video\/(mp4|webm|ogg))$/;

// Bearer token, not cookie: releasing any origin does not open CSRF. That's what let the
// front-end of `pnpm dev:client` (another port) send files.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Range, X-Vertice-Nome, X-Vertice-Tipo, X-Vertice-Id-Local",
};

function responder(resposta, status, body) {
  resposta.writeHead(status, { ...CORS, "Content-Type": "application/json; charset=utf-8" });
  resposta.end(JSON.stringify(body));
}

// When the system does not say the type (happens with.mp3,.m4a,.ogg…), the extension says.
// Without this, the file would become a download instead of playing in the chat.
const TIPO_PELA_EXTENSAO = {
  mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", oga: "audio/ogg",
  opus: "audio/ogg", wav: "audio/wav", flac: "audio/flac", weba: "audio/webm",
  mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", ogv: "video/ogg",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", avif: "image/avif", bmp: "image/bmp", pdf: "application/pdf",
  txt: "text/plain",
};

export function tipoDoArquivo(declarado, name) {
  if (MIME.test(declarado) && declarado !== "application/octet-stream") return declarado;
  const extensao = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  return TIPO_PELA_EXTENSAO[extensao] ?? "application/octet-stream";
}

/**
 * `Range: bytes=…` → section with end included. Just a break (that's what players
 * ask). null = no section request; "outside" = request beyond the file.
 */
function faixaPedida(cabecalho, total) {
  const partes = /^bytes=(\d*)-(\d*)$/.exec(String(cabecalho ?? "").trim());
  if (!partes || (!partes[1] && !partes[2])) return null;
  let start;
  let fim;
  if (!partes[1]) {
    // "-N": the last N bytes.
    start = Math.max(0, total - Number(partes[2]));
    fim = total - 1;
  } else {
    start = Number(partes[1]);
    fim = partes[2] ? Math.min(Number(partes[2]), total - 1) : total - 1;
  }
  return start >= total || start > fim ? "fora" : { inicio: start, fim };
}

export function nomeSeguro(bruto) {
  let name = "arquivo";
  try {
    name = decodeURIComponent(String(bruto ?? ""));
  } catch {
    /*
     * poorly coded: it becomes generic
     */
  }
  // Name is just a label — it never becomes a path — but bar and control have no why appear in
  // it.
  name = name.replace(/[\u0000-\u001f\u007f/\\]/g, "_").trim().slice(0, 200);
  return name || "arquivo";
}

export function criarRotasDeArquivo({ servico, armazenamento, assinador, salas, maxBytes }) {
  async function receber(pedido, resposta) {
    const token = /^Bearer (.+)$/.exec(pedido.headers.authorization ?? "")?.[1];
    const socket = token ? await salas.socketPorToken(token) : null;
    if (!socket || !servico.salaDoChat(socket))
      return responder(resposta, 401, { erro: "Entre numa sala para enviar arquivos." });
    // Room that restricts messages refuses the body before wasting bandwidth.
    if (!servico.podeConversar(socket)) {
      pedido.resume();
      return responder(resposta, 403, { erro: "Você não pode enviar mensagens nesta sala." });
    }

    const declarado = Number(pedido.headers["content-length"]);
    if (declarado > maxBytes) {
      // Respond now, without recording anything, and discard what is still coming.
      responder(resposta, 413, { erro: "Arquivo grande demais." });
      pedido.resume();
      return;
    }

    let gravado;
    try {
      gravado = await armazenamento.salvar(
        pedido,
        maxBytes,
        Number.isFinite(declarado) && declarado > 0 ? declarado : undefined,
      );
    } catch (erro) {
      if (erro instanceof ArquivoGrandeDemais)
        return responder(resposta, 413, { erro: "Arquivo grande demais." });
      throw erro;
    }
    // The person may have left the room while the file was being uploaded.
    if (!servico.salaDoChat(socket)) {
      await armazenamento.apagar(gravado.id);
      return responder(resposta, 409, { erro: "Você saiu da sala." });
    }
    const tipoDeclarado = String(pedido.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
    const name = nomeSeguro(pedido.headers["x-vertice-nome"]);
    const message = await servico.publicarArquivo(socket, {
      arquivoId: gravado.id,
      nome: name,
      mime: tipoDoArquivo(tipoDeclarado, name),
      tamanho: gravado.tamanho,
      tipo: pedido.headers["x-vertice-tipo"],
      idLocal: String(pedido.headers["x-vertice-id-local"] ?? "").slice(0, 64) || null,
    });
    // Permission taken mid-upload: the file is not orphaned or leaked.
    if (!message) {
      await armazenamento.apagar(gravado.id);
      return responder(resposta, 403, { erro: "Você não pode enviar mensagens nesta sala." });
    }
    responder(resposta, 201, { mensagem: message });
  }

  async function entregar(arquivoId, pedido, busca, resposta) {
    if (!assinador.conferir(arquivoId, busca.get("exp"), busca.get("sig")))
      return responder(resposta, 403, { erro: "Link inválido ou vencido." });
    const linha = await servico.arquivoParaBaixar(arquivoId);
    if (!linha) return responder(resposta, 404, { erro: "Arquivo não existe mais." });
    let total;
    try {
      total = await armazenamento.tamanho(arquivoId);
    } catch {
      return responder(resposta, 404, { erro: "Arquivo não existe mais." });
    }
    // Audio and video players ask for sections to be skipped; without this, nothing forward or
    // backward.
    const faixa = faixaPedida(pedido.headers.range, total);
    if (faixa === "fora") {
      resposta.writeHead(416, { ...CORS, "Content-Range": `bytes */${total}` });
      return resposta.end();
    }
    const aberto = await armazenamento.abrir(arquivoId, faixa ?? {});
    const mostravel = MOSTRAVEL.test(linha.arquivo_mime);
    resposta.writeHead(faixa ? 206 : 200, {
      ...CORS,
      "Access-Control-Expose-Headers": "Content-Range, Accept-Ranges",
      "Accept-Ranges": "bytes",
      ...(faixa ? { "Content-Range": `bytes ${faixa.inicio}-${faixa.fim}/${total}` } : {}),
      "Content-Type": mostravel ? linha.arquivo_mime : "application/octet-stream",
      "Content-Length": faixa ? faixa.fim - faixa.inicio + 1 : total,
      "Content-Disposition": `${mostravel ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(linha.arquivo_nome)}`,
      "X-Content-Type-Options": "nosniff",
      // Even when opened directly in a tab, the file does not run at all.
      "Content-Security-Policy": "sandbox",
      "Cache-Control": "private, max-age=86400",
    });
    aberto.fluxo.pipe(resposta);
  }

  /**
   * Returns false if the request is not from chat.
   */
  return async function rotas(pedido, resposta) {
    const url = new URL(pedido.url, "http://local");
    if (url.pathname === "/chat/arquivos") {
      if (pedido.method === "OPTIONS") {
        resposta.writeHead(204, CORS).end();
        return true;
      }
      if (pedido.method === "POST") {
        await receber(pedido, resposta);
        return true;
      }
    }
    const download = /^\/chat\/arquivos\/([^/]+)$/.exec(url.pathname);
    if (download && pedido.method === "GET") {
      if (!UUID.test(download[1])) responder(resposta, 404, { erro: "Não encontrado." });
      else await entregar(download[1], pedido, url.searchParams, resposta);
      return true;
    }
    return false;
  };
}
