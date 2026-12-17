// Uploading and downloading chat files. Files do not pass through WebSocket: 100 MB there
// would block the signaling of everyone behind them and force the server holding everything in
// memory.
import { FileTooLarge } from "./storage.js";
import { UUID } from "../../shared/uuid.js";
import { createResponder } from "../http-json.js";
import { sanitizeUpload } from "../uploads/sanitize.js";

const MIME = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/;

// Only what the browser shows without executing anything goes "inline". SVG is left out on
// purpose: it is XML scripted, and served from here would run in the app's origin.
const DISPLAYABLE = /^(image\/(png|jpeg|gif|webp|avif|bmp)|audio\/[a-z0-9.+-]+|video\/(mp4|webm|ogg))$/;

// Bearer token, not cookie: releasing any origin does not open CSRF. That's what let the
// front-end of `pnpm dev:client` (another port) send files.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Range, X-Vertice-Name, X-Vertice-Kind, X-Vertice-Nome, X-Vertice-Tipo, X-Vertice-Id-Local",
};

const respond = createResponder(CORS);

// When the system does not say the type (happens with.mp3,.m4a,.ogg…), the extension says.
// Without this, the file would become a download instead of playing in the chat.
const TYPE_BY_EXTENSION = {
  mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", oga: "audio/ogg",
  opus: "audio/ogg", wav: "audio/wav", flac: "audio/flac", weba: "audio/webm",
  mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", ogv: "video/ogg",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  webp: "image/webp", avif: "image/avif", bmp: "image/bmp", pdf: "application/pdf",
  txt: "text/plain",
};

export function fileType(declared, name) {
  if (MIME.test(declared) && declared !== "application/octet-stream") return declared;
  const extension = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  return TYPE_BY_EXTENSION[extension] ?? "application/octet-stream";
}

/**
 * `Range: bytes=…` → section with end included. Just a break (that's what players
 * ask). null = no section request; "outside" = request beyond the file.
 */
function requestedRange(header, total) {
  const parts = /^bytes=(\d*)-(\d*)$/.exec(String(header ?? "").trim());
  if (!parts || (!parts[1] && !parts[2])) return null;
  let start;
  let end;
  if (!parts[1]) {
    // "-N": the last N bytes.
    start = Math.max(0, total - Number(parts[2]));
    end = total - 1;
  } else {
    start = Number(parts[1]);
    end = parts[2] ? Math.min(Number(parts[2]), total - 1) : total - 1;
  }
  return start >= total || start > end ? "outside" : { start, end };
}

export function safeName(rawValue) {
  let name = "file";
  try {
    name = decodeURIComponent(String(rawValue ?? ""));
  } catch {
    /*
     * poorly coded: it becomes generic
     */
  }
  // Name is just a label — it never becomes a path — but bar and control have no why appear in
  // it.
  name = name.replace(/[\u0000-\u001f\u007f/\\]/g, "_").trim().slice(0, 200);
  return name || "file";
}

export function createFileRoutes({ service, storage, signer, rooms, maxBytes }) {
  async function upload(request, response) {
    const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1];
    const socket = token ? await rooms.socketByToken(token) : null;
    if (!socket || !service.chatRoomOf(socket))
      return respond(response, 401, { erro: "Entre numa sala para enviar arquivos." });
    // Room that restricts messages refuses the body before wasting bandwidth.
    if (!service.canAttachHere(socket)) {
      request.resume();
      return respond(response, 403, { erro: "Você não pode enviar arquivos nesta sala." });
    }

    const declared = Number(request.headers["content-length"]);
    if (declared > maxBytes) {
      // Respond now, without recording anything, and discard what is still coming.
      respond(response, 413, { erro: "Arquivo grande demais." });
      request.resume();
      return;
    }

    const declaredType = String(request.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
    // The current client uses the English header names; keep accepting the old
    // Portuguese names so older desktop builds keep working.
    const rawName =
      request.headers["x-vertice-name"] ?? request.headers["x-vertice-nome"];
    const name = safeName(rawName);
    const mime = fileType(declaredType, name);
    const kind =
      request.headers["x-vertice-kind"] ?? request.headers["x-vertice-tipo"];
    let saved;
    try {
      const cleaned = await sanitizeUpload(request, {
        mime,
        name,
        byteLimit: maxBytes,
      });
      saved = await storage.save(cleaned.stream, maxBytes, cleaned.size);
    } catch (cause) {
      if (cause instanceof FileTooLarge)
        return respond(response, 413, { erro: "Arquivo grande demais." });
      throw cause;
    }
    // The person may have left the room while the file was being uploaded.
    if (!service.chatRoomOf(socket)) {
      await storage.delete(saved.id);
      return respond(response, 409, { erro: "Você saiu da sala." });
    }
    const message = await service.publishFile(socket, {
      fileId: saved.id,
      name,
      mime,
      size: saved.size,
      kind,
      localId: String(request.headers["x-vertice-id-local"] ?? "").slice(0, 64) || null,
    });
    // Permission taken mid-upload: the file is not orphaned or leaked.
    if (!message) {
      await storage.delete(saved.id);
      return respond(response, 403, { erro: "Você não pode enviar mensagens nesta sala." });
    }
    respond(response, 201, { mensagem: message });
  }

  async function deliver(fileId, request, query, response) {
    if (!signer.verify(fileId, query.get("exp"), query.get("sig")))
      return respond(response, 403, { erro: "Link inválido ou vencido." });
    const row = await service.fileToDownload(fileId);
    if (!row) return respond(response, 404, { erro: "Arquivo não existe mais." });
    let total;
    try {
      total = await storage.size(fileId);
    } catch {
      return respond(response, 404, { erro: "Arquivo não existe mais." });
    }
    // Audio and video players ask for sections to be skipped; without this, nothing forward or
    // backward.
    const range = requestedRange(request.headers.range, total);
    if (range === "outside") {
      response.writeHead(416, { ...CORS, "Content-Range": `bytes */${total}` });
      return response.end();
    }
    const open = await storage.open(fileId, range ?? {});
    const displayable = DISPLAYABLE.test(row.arquivo_mime);
    response.writeHead(range ? 206 : 200, {
      ...CORS,
      "Access-Control-Expose-Headers": "Content-Range, Accept-Ranges",
      "Accept-Ranges": "bytes",
      ...(range ? { "Content-Range": `bytes ${range.start}-${range.end}/${total}` } : {}),
      "Content-Type": displayable ? row.arquivo_mime : "application/octet-stream",
      "Content-Length": range ? range.end - range.start + 1 : total,
      "Content-Disposition": `${displayable ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(row.arquivo_nome)}`,
      "X-Content-Type-Options": "nosniff",
      // Even when opened directly in a tab, the file does not run at all.
      "Content-Security-Policy": "sandbox",
      "Cache-Control": "private, max-age=86400",
    });
    open.stream.pipe(response);
  }

  /**
   * Returns false if the request is not from chat.
   */
  return async function routes(request, response) {
    const url = new URL(request.url, "http://local");
    if (url.pathname === "/chat/arquivos") {
      if (request.method === "OPTIONS") {
        response.writeHead(204, CORS).end();
        return true;
      }
      if (request.method === "POST") {
        await upload(request, response);
        return true;
      }
    }
    const download = /^\/chat\/arquivos\/([^/]+)$/.exec(url.pathname);
    if (download && request.method === "GET") {
      if (!UUID.test(download[1])) respond(response, 404, { erro: "Não encontrado." });
      else await deliver(download[1], request, url.searchParams, response);
      return true;
    }
    return false;
  };
}
