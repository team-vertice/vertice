// Chat by room. Single point of entry: the server mounts it with `createChat` and talks to it only
// through these hooks — messages `chat:*`, routes `/chat/` and the room removed notice. From
// the server, chat only knows the `rooms` port:
//
// roomOf(socket) → code of the room the socket is in, or null
//   members(code)         → sockets in that room
//   send(socket, msg)     → sends a message to a socket
// socketByToken(token) → the socket that owns the session token, or null
// existingRooms() → codes of rooms that exist now
// isRoomProtected(code) → does the room have a password? (rooms with a password cannot be spied
// on)
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { FileTooLarge, createDiskStorage } from "./storage.js";
import { createS3Storage } from "./storage-s3.js";
import { safeName, fileType } from "./http.js";
import { sanitizeUpload } from "../uploads/sanitize.js";
import { createSigner } from "./signature.js";
import { openDatabase } from "./database.js";
import { createFileRoutes } from "./http.js";
import { createRepository } from "./repository.js";
import { createChatService } from "./service.js";

const ONE_HOUR = 60 * 60 * 1000;

/**
 * @param {object} options
 * @param {object} options.rooms         the port described above
 * @param {string} options.dataDir       SQLite and files folder
 * @param {string} [options.databaseUrl] Postgres; without it, SQLite
 * @param {string} [options.databaseFile] SQLite path (":memory:" in tests)
 * @param {number|null} [options.days]   validity of unpinned items; null = permanent
 * @param {number} [options.maxMb]       limit per file
 * @param {object} [options.s3]          { endpoint, bucket, user, password }: files
 *                                      on a MinIO/S3 instead of the `dataDir` folder
 * @param {Function|null} [options.fetchPreview] link preview (preview.js); null disables
 */
export async function createChat({
  rooms,
  dataDir,
  databaseUrl,
  databaseFile = join(dataDir, "chat.sqlite"),
  days = null,
  maxMb = 100,
  s3,
  fetchPreview = null,
  canModerate = () => false,
  canPin = () => true,
  canAccess = () => true,
  canChat = () => true,
  canRead = () => true,
  canAttach = () => true,
  canEmbed = () => true,
  canMentionAll = () => true,
  mention = null,
  now = Date.now,
}) {
  // SQLite does not create the file folder itself.
  await mkdir(dataDir, { recursive: true });
  const db = await openDatabase({ url: databaseUrl, file: databaseFile });
  const storage = s3?.endpoint
    ? createS3Storage(s3)
    : createDiskStorage(dataDir);
  const signer = createSigner({ now });
  const service = createChatService({
    repository: createRepository(db),
    storage,
    signer,
    rooms,
    days,
    fetchPreview,
    canModerate,
    canPin,
    canAccess,
    canChat,
    canRead,
    canAttach,
    canEmbed,
    canMentionAll,
    mention,
    now,
  });
  const routes = createFileRoutes({
    service,
    storage,
    signer,
    rooms,
    maxBytes: maxMb * 1024 * 1024,
  });

  const failed = (error) => console.error("[chat]", error);
  await service.cleanOrphans();
  await service.clean();
  const cleanupTimer = days ? setInterval(() => service.clean().catch(failed), ONE_HOUR) : null;
  cleanupTimer?.unref();

  return {
    /** Handles a `chat:*` message from the WebSocket. */
    async onMessage(socket, message) {
      try {
        if (message.type === "chat:history")
          await service.history(
            socket,
            message.before,
            typeof message.room === "string" ? message.room.toUpperCase().slice(0, 8) : undefined,
          );
        else if (message.type === "chat:peek") await service.peek(socket, message.room);
        else if (message.type === "chat:stop-peeking") service.stopPeeking(socket);
        else if (message.type === "chat:send")
          await service.sendText(socket, message.messageText, message.idLocal);
        else if (message.type === "chat:pin")
          await service.pin(socket, message.id, Boolean(message.pin));
        else if (message.type === "chat:delete") await service.deleteMessage(socket, message.id);
      } catch (cause) {
        failed(cause);
        rooms.send(socket, { type: "chat:erro", message: "O chat falhou; tente de novo." });
      }
    },

    /**
     * Handles a request HTTP; returns false if he is not from the chat.
     */
    async onHttp(request, response) {
      try {
        return await routes(request, response);
      } catch (cause) {
        failed(cause);
        if (!response.headersSent) response.writeHead(500).end();
        else response.destroy();
        return true;
      }
    },

    /**
     * Opens the reading of a text room (the password has already been checked).
     */
    openReading: (socket, code) =>
      service.peek(socket, code, { passwordChecked: true }),

    // ---- bots hooks (server/bots/): read multiple channels, write to one
    // chosen channel and receive the history without entering the room. The bot passes a
    // virtual socket with synthetic `name` and `conta`; Nothing here knows that.
    watch: (socket, codes) => service.watch(socket, codes),
    stopWatching: (socket) => service.stopWatching(socket),
    sendTextTo: (socket, code, text) =>
      service.sendTextTo(socket, code, text),
    historyOf: (socket, code, options) =>
      service.historyOf(socket, code, options),
    deleteIn: (socket, code, id) => service.deleteIn(socket, code, id),
    purgeAuthor: (who) => service.purgeAuthor(who),

    /**
     * Audio (or any file) published to a channel by code — this is how
     * the bot sends a voice message. The body arrives raw (`stream`), as in
     * chat upload: no multipart and no holding the file in memory.
     * Returns `{ mensagem }` or `{ erro, status }`.
     */
    async uploadFileTo(socket, code, { stream, name, mime, kind = "arquivo" }) {
      const room = String(code ?? "").toUpperCase().slice(0, 8);
      if (!room || !rooms.existingRooms().includes(room))
        return { erro: "Sala não encontrada.", status: 404 };
      if (!service.canAttachIn(socket, room))
        return { erro: "O bot não pode enviar arquivos nesta sala.", status: 403 };
      const cleanName = safeName(name || "file");
      const cleanMime = fileType(mime, cleanName);
      const limit = maxMb * 1024 * 1024;
      let saved;
      try {
        const cleaned = await sanitizeUpload(stream, {
          mime: cleanMime,
          name: cleanName,
          byteLimit: limit,
        });
        saved = await storage.save(cleaned.stream, limit, cleaned.size);
      } catch (cause) {
        if (cause instanceof FileTooLarge)
          return { erro: `Arquivo maior que ${maxMb} MB.`, status: 413 };
        throw cause;
      }
      const message = await service.publishFileTo(socket, room, {
        fileId: saved.id,
        name: cleanName,
        mime: cleanMime,
        size: saved.size,
        kind: kind === "voz" ? "voz" : "arquivo",
      });
      // Permission taken mid-upload: the file is not orphaned or leaked.
      if (!message) {
        await storage.delete(saved.id);
        return { erro: "O bot não pode enviar arquivos nesta sala.", status: 403 };
      }
      return { mensagem: message };
    },

    /**
     * The socket has entered a room: reading from outside ends. Without this, the room
     * opened before would continue to be the write target after the switch.
     */
    onJoin: (socket) => service.stopPeeking(socket),

    /**
     * The socket closed: it disappears from the list of those who read it from outside.
     */
    onDisconnect: (socket) => service.onDisconnect(socket),

    onRoomRemoved: (code) => service.onRoomRemoved(code).catch(failed),

    clean: () => service.clean(),
    cleanOrphans: () => service.cleanOrphans(),

    async close() {
      if (cleanupTimer) clearInterval(cleanupTimer);
      await db.destroy();
    },
  };
}
