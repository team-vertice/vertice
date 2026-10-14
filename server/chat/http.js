// Upload e download dos arquivos do chat. Arquivos não passam pelo WebSocket:
// 100 MB ali travariam a sinalização de todo mundo atrás deles e obrigariam o
// servidor a segurar tudo na memória.
import { ArquivoGrandeDemais } from "./armazenamento.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MIME = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/;

// Só o que o navegador mostra sem executar nada vai "inline". SVG fica de fora
// de propósito: é XML com script, e servido daqui rodaria na origem do app.
const MOSTRAVEL = /^(image\/(png|jpeg|gif|webp|avif|bmp)|audio\/[a-z0-9.+-]+|video\/(mp4|webm|ogg))$/;

// Bearer token, não cookie: liberar qualquer origem não abre CSRF. É o que
// deixa o front-end do `pnpm dev:client` (outra porta) enviar arquivos.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, X-Vertice-Nome, X-Vertice-Tipo, X-Vertice-Id-Local",
};

function responder(resposta, status, corpo) {
  resposta.writeHead(status, { ...CORS, "Content-Type": "application/json; charset=utf-8" });
  resposta.end(JSON.stringify(corpo));
}

function nomeSeguro(bruto) {
  let nome = "arquivo";
  try {
    nome = decodeURIComponent(String(bruto ?? ""));
  } catch {
    /* mal codificado: fica o genérico */
  }
  // Nome é só rótulo — nunca vira caminho —, mas barra e controle não têm
  // por que aparecer nele.
  nome = nome.replace(/[\u0000-\u001f\u007f/\\]/g, "_").trim().slice(0, 200);
  return nome || "arquivo";
}

export function criarRotasDeArquivo({ servico, armazenamento, assinador, salas, maxBytes }) {
  async function receber(pedido, resposta) {
    const token = /^Bearer (.+)$/.exec(pedido.headers.authorization ?? "")?.[1];
    const socket = token ? salas.socketPorToken(token) : null;
    if (!socket || !salas.salaDe(socket))
      return responder(resposta, 401, { erro: "Entre numa sala para enviar arquivos." });

    const declarado = Number(pedido.headers["content-length"]);
    if (declarado > maxBytes) {
      // Responde já, sem gravar nada, e descarta o que ainda estiver chegando.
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
    // A pessoa pode ter saído da sala enquanto o arquivo subia.
    if (!salas.salaDe(socket)) {
      await armazenamento.apagar(gravado.id);
      return responder(resposta, 409, { erro: "Você saiu da sala." });
    }
    const tipoDeclarado = String(pedido.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
    const mensagem = await servico.publicarArquivo(socket, {
      arquivoId: gravado.id,
      nome: nomeSeguro(pedido.headers["x-vertice-nome"]),
      mime: MIME.test(tipoDeclarado) ? tipoDeclarado : "application/octet-stream",
      tamanho: gravado.tamanho,
      tipo: pedido.headers["x-vertice-tipo"],
      idLocal: String(pedido.headers["x-vertice-id-local"] ?? "").slice(0, 64) || null,
    });
    responder(resposta, 201, { mensagem });
  }

  async function entregar(arquivoId, busca, resposta) {
    if (!assinador.conferir(arquivoId, busca.get("exp"), busca.get("sig")))
      return responder(resposta, 403, { erro: "Link inválido ou vencido." });
    const linha = await servico.arquivoParaBaixar(arquivoId);
    if (!linha) return responder(resposta, 404, { erro: "Arquivo não existe mais." });
    let aberto;
    try {
      aberto = await armazenamento.abrir(arquivoId);
    } catch {
      return responder(resposta, 404, { erro: "Arquivo não existe mais." });
    }
    const mostravel = MOSTRAVEL.test(linha.arquivo_mime);
    resposta.writeHead(200, {
      ...CORS,
      "Content-Type": mostravel ? linha.arquivo_mime : "application/octet-stream",
      "Content-Length": aberto.tamanho,
      "Content-Disposition": `${mostravel ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(linha.arquivo_nome)}`,
      "X-Content-Type-Options": "nosniff",
      // Mesmo aberto direto numa aba, o arquivo não roda nada.
      "Content-Security-Policy": "sandbox",
      "Cache-Control": "private, max-age=86400",
    });
    aberto.fluxo.pipe(resposta);
  }

  /** Devolve false se o pedido não é do chat. */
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
    const baixar = /^\/chat\/arquivos\/([^/]+)$/.exec(url.pathname);
    if (baixar && pedido.method === "GET") {
      if (!UUID.test(baixar[1])) responder(resposta, 404, { erro: "Não encontrado." });
      else await entregar(baixar[1], url.searchParams, resposta);
      return true;
    }
    return false;
  };
}
