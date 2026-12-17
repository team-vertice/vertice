// Global soundboard panel. An effect is an icon, a text
// and a short audio clip (up to 10 s). The list is server-wide, not per room, and
// lives in the database — the same one as chat (SQLite or Postgres), in `efeitos_*` tables.
//
// The audio lives in MinIO (or wherever `storage` points) and the row stores only the
// `arquivo_id`. Without storage, it stays in the row itself, as base64. Old
// rows, with audio in the database, move up to storage on startup.
//
// On the server side this module knows only the chat's rooms port, plus
// `all()` (named sockets) to announce list changes.
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { createResponder } from "../http-json.js";
import { pipeline } from "node:stream/promises";
import { openDatabase } from "../chat/database.js";
import { stripMetadata } from "../uploads/sanitize.js";
import { englishSchemaMigration } from "./migration-english.js";

const MAX_BYTES = 1024 * 1024;
const MAX_EFFECTS = 200;
const MAX_TEXT = 40;
const MAX_ICON = 16;
const MAX_IMAGE = 32 * 1024;
const TOUCH_WAIT_MS = 1000;
const MIME = /^audio\/[a-z0-9][a-z0-9.+-]*$/;
import { UUID } from "../../shared/uuid.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type",
};

export const migrations = {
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

migrations["002_efeitos_arquivo"] = {
  // Audio id in storage; null while it is still in the `audio` column.
  async up(db) {
    await db.schema.alterTable("efeitos").addColumn("arquivo_id", "text").execute();
  },
  async down(db) {
    await db.schema.alterTable("efeitos").dropColumn("arquivo_id").execute();
  },
};

migrations["003_english_schema"] = englishSchemaMigration;

const publicEffect = (row) => ({
  id: row.id,
  text: row.text,
  icon: row.icon,
  author: row.author,
  mime: row.mime,
  createdAt: Number(row.created_at),
});

// The HTTP API still keeps the historical Portuguese shape.
const httpEffect = (effect) => ({
  id: effect.id,
  texto: effect.text,
  icone: effect.icon,
  autor: effect.author,
  mime: effect.mime,
  criadoEm: effect.createdAt,
});

function clean(raw, max) {
  return String(raw ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max);
}

// Image as icon: only formats the browser draws without executing anything (SVG
// is out: it is XML with script).
const IMAGE_PATTERN = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/;

/** Emoji/short text or a small image; anything else becomes "". */
function validIcon(raw) {
  const value = String(raw ?? "").trim();
  if (value.startsWith("data:")) {
    if (value.length > MAX_IMAGE) return "";
    const match = IMAGE_PATTERN.exec(value);
    if (!match) return "";
    const mime = `image/${match[1]}`;
    const bytes = stripMetadata(Buffer.from(match[2], "base64"), { mime });
    const cleaned = `data:${mime};base64,${bytes.toString("base64")}`;
    return cleaned.length <= MAX_IMAGE ? cleaned : "";
  }
  return clean(value, MAX_ICON);
}

const respond = createResponder(CORS);

/** Reads the whole body, rejecting anyone over the limit without buffering the excess. */
function readBody(request, limit) {
  return new Promise((ok, failure) => {
    const chunks = [];
    let total = 0;
    request.on("data", (p) => {
      total += p.length;
      if (total > limit) {
        chunks.length = 0;
        request.pause();
        ok(null);
        return;
      }
      chunks.push(p);
    });
    request.on("end", () => ok(Buffer.concat(chunks)));
    request.on("error", failure);
  });
}

/**
 * @param {object} options
 * @param {object} options.rooms  the chat port (`roomOf`, `members`, `send`, `socketByToken`)
 * @param {Function} options.all returns the identified sockets
 * @param {string} options.dataDir  SQLite folder
 * @param {object} [options.storage] save/open/delete (MinIO); without it the audio stays in the database
 */
export async function createEffects({
  rooms,
  all,
  dataDir,
  databaseUrl,
  storage = null,
  databaseFile = join(dataDir, "efeitos.sqlite"),
  canRemove = () => true,
  // Creating an effect requires permission in server mode; in local mode anyone
  // can create one, as it has always been.
  canAdd = () => true,
  canPlay = () => true,
  now = Date.now,
}) {
  await mkdir(dataDir, { recursive: true });
  const db = await openDatabase({
    url: databaseUrl,
    file: databaseFile,
    migrations,
    prefix: "efeitos",
  });

  const columns = ["id", "text", "icon", "author", "mime", "created_at"];
  const list = async () =>
    (await db.selectFrom("effects").select(columns).orderBy("created_at", "asc").execute()).map(publicEffect);

  /** Moves audio that is still in the database up to storage, one row at a time. */
  async function migrateAudios() {
    if (!storage) return 0;
    const pending = await db
      .selectFrom("effects")
      .select(["id", "audio", "mime"])
      .where("file_id", "is", null)
      .where("audio", "!=", "")
      .execute();
    let migrated = 0;
    for (const { id, audio, mime } of pending) {
      const bytes = stripMetadata(Buffer.from(audio, "base64"), { mime });
      const { id: fileId } = await storage.save(Readable.from([bytes]), MAX_BYTES, bytes.length);
      // Only clears the column after reading back what was stored.
      const read = await buffer((await storage.open(fileId)).stream);
      if (!read.equals(bytes)) {
        await storage.delete(fileId);
        throw new Error(`effect ${id}: storage returned different bytes`);
      }
      await db
        .updateTable("effects")
        .set({ file_id: fileId, audio: "" })
        .where("id", "=", id)
        .execute();
      migrated += 1;
    }
    if (migrated) console.log(`[effects] ${migrated} audio file(s) migrated to storage`);
    return migrated;
  }
  // In the background: the panel already works (each row switches location at once).
  const audioMigration = migrateAudios().catch((error) => {
    console.error("[effects] audio migration failed; continuing to read from the database:", error.message);
    return 0;
  });

  const announce = (message) => {
    for (const socket of all()) rooms.send(socket, message);
  };

  async function createFromRequest(request, response) {
    const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1];
    const socket = token ? await rooms.socketByToken(token) : null;
    if (!socket?.name) return respond(response, 401, { erro: "Entre para criar efeitos." });
    if (!canAdd(socket)) {
      request.resume();
      return respond(response, 403, { erro: "Você não tem permissão para adicionar efeitos." });
    }

    // JSON with base64 audio: the icon can be an image, which does not fit in
    // an HTTP header. 4/3 of the audio, plus the icon and some slack.
    const bodyLimit = Math.ceil((MAX_BYTES * 4) / 3) + MAX_IMAGE + 4096;
    if (Number(request.headers["content-length"]) > bodyLimit) {
      respond(response, 413, { erro: "Áudio grande demais." });
      request.resume();
      return;
    }
    const raw = await readBody(request, bodyLimit);
    if (!raw) return respond(response, 413, { erro: "Áudio grande demais." });

    let data;
    try {
      data = JSON.parse(raw.toString("utf8"));
    } catch {
      return respond(response, 400, { erro: "Pedido inválido." });
    }
    const mime = String(data.mime ?? "").split(";")[0].trim().toLowerCase();
    const text = clean(data.texto, MAX_TEXT);
    const icon = validIcon(data.icone);
    const rawAudio = Buffer.from(String(data.audio ?? ""), "base64");
    const audio = stripMetadata(rawAudio, { mime });
    if (!MIME.test(mime) || !audio.length)
      return respond(response, 415, { erro: "Envie um arquivo de áudio." });
    if (audio.length > MAX_BYTES) return respond(response, 413, { erro: "Áudio grande demais." });
    if (!text || !icon)
      return respond(response, 400, { erro: "Informe um ícone (emoji ou imagem) e um texto." });

    const { n } = await db
      .selectFrom("effects")
      .select((e) => e.fn.countAll().as("n"))
      .executeTakeFirst();
    if (Number(n) >= MAX_EFFECTS)
      return respond(response, 409, { erro: "O painel está cheio; remova algum efeito." });

    let fileId = null;
    if (storage) {
      try {
        ({ id: fileId } = await storage.save(Readable.from([audio]), MAX_BYTES, audio.length));
      } catch (cause) {
        console.error("[effects] could not save the audio:", cause.message);
        return respond(response, 503, { erro: "Não consegui guardar o áudio; tente de novo." });
      }
    }
    const row = {
      id: randomUUID(),
      text: text,
      icon: icon,
      author: socket.name,
      mime,
      audio: fileId ? "" : audio.toString("base64"),
      file_id: fileId,
      created_at: now(),
    };
    try {
      await db.insertInto("effects").values(row).execute();
    } catch (cause) {
      // Without the row, the object would be left ownerless.
      if (fileId) await storage.delete(fileId).catch(() => {});
      throw cause;
    }
    const effect = publicEffect(row);
    announce({ type: "effect:new", effect });
    respond(response, 201, { efeito: httpEffect(effect) });
  }

  async function deliver(id, response) {
    const row = await db
      .selectFrom("effects")
      .select(["mime", "audio", "file_id"])
      .where("id", "=", id)
      .executeTakeFirst();
    if (!row) return respond(response, 404, { erro: "Efeito não existe mais." });
    const headers = (size) => ({
      ...CORS,
      "Content-Type": row.mime,
      "Content-Length": size,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
      "Cache-Control": "private, max-age=86400",
    });
    if (row.file_id) {
      if (!storage) return respond(response, 503, { erro: "O storage dos efeitos não está configurado." });
      let open;
      try {
        open = await storage.open(row.file_id);
      } catch {
        return respond(response, 404, { erro: "Efeito não existe mais." });
      }
      response.writeHead(200, headers(open.size));
      await pipeline(open.stream, response).catch(() => {});
      return;
    }
    const bytes = Buffer.from(row.audio, "base64");
    response.writeHead(200, headers(bytes.length));
    response.end(bytes);
  }

  return {
    /** Removes every effect a person created (used when an IP ban erases their content). */
    async removeByAuthor(author) {
      const rows = await db
        .selectFrom("effects")
        .select(["id", "file_id"])
        .where("author", "=", author)
        .execute();
      if (!rows.length) return 0;
      await db.deleteFrom("effects").where("author", "=", author).execute();
      for (const row of rows) {
        if (row.file_id && storage)
          await storage
            .delete(row.file_id)
            .catch((error) =>
              console.warn("[effects] object not deleted:", error.message),
            );
        announce({ type: "effect:removed", id: row.id });
      }
      return rows.length;
    },

    /** `effect:*` WebSocket message. */
    async onMessage(socket, message) {
      if (message.type === "effect:list") {
        rooms.send(socket, { type: "effect:listed", effects: await list() });
      } else if (message.type === "effect:remove") {
        if (!canRemove(socket)) {
          rooms.send(socket, {
            type: "error",
            message: "Você não tem permissão para isso.",
          });
          return;
        }
        const id = String(message.id ?? "");
        if (!UUID.test(id)) return;
        const row = await db
          .selectFrom("effects")
          .select("file_id")
          .where("id", "=", id)
          .executeTakeFirst();
        const { numDeletedRows } = await db
          .deleteFrom("effects")
          .where("id", "=", id)
          .executeTakeFirst();
        if (Number(numDeletedRows) > 0) {
          if (row?.file_id && storage)
            await storage.delete(row.file_id).catch((error) =>
              console.warn("[effects] object not deleted:", error.message),
            );
          announce({ type: "effect:removed", id });
        }
      } else if (message.type === "effect:play") {
        const id = String(message.id ?? "");
        const room = rooms.roomOf(socket);
        if (!room || !UUID.test(id)) return;
        if (!canPlay(socket, room)) {
          rooms.send(socket, {
            type: "error",
            message: "Você não pode tocar efeitos nesta sala.",
          });
          return;
        }
        // Deafened users do not use effects.
        if (socket.presence?.deafened) return;
        const timestamp = now();
        if (timestamp - (socket.lastEffect ?? 0) < TOUCH_WAIT_MS) return;
        socket.lastEffect = timestamp;
        const row = await db
          .selectFrom("effects")
          .select(["id", "icon", "text"])
          .where("id", "=", id)
          .executeTakeFirst();
        if (!row) return;
        // The whole room, including the person who triggered it.
        for (const member of rooms.members(room))
          rooms.send(member, {
            type: "effect:played",
            from: socket.id,
            id: row.id,
            icon: row.icon,
            text: row.text,
          });
      }
    },

    /** HTTP request; false if it is not for effects. */
    async onHttp(request, response) {
      const url = new URL(request.url, "http://local");
      if (url.pathname === "/efeitos") {
        if (request.method === "OPTIONS") {
          response.writeHead(204, CORS).end();
          return true;
        }
        if (request.method === "POST") {
          await createFromRequest(request, response);
          return true;
        }
      }
      const audio = /^\/efeitos\/([^/]+)$/.exec(url.pathname);
      if (audio && request.method === "GET") {
        if (!UUID.test(audio[1])) respond(response, 404, { erro: "Não encontrado." });
        else await deliver(audio[1], response);
        return true;
      }
      return false;
    },

    list,
    /** Resolves when the old audio files finish uploading (for tests). */
    audioMigration,
    close: async () => {
      await audioMigration;
      await db.destroy();
    },
  };
}
