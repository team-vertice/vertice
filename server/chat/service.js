// Chat rules: who can read and write, what stays, what expires, and who is
// notified. It knows nothing about WebSocket, HTTP, or the database underneath —
// only the interfaces it receives.
import { randomUUID } from "node:crypto";

const PAGE_SIZE = 100;
const MAX_CHARACTERS = 4000;
// Download URL lifetime. History is resent with fresh signatures every time
// someone joins the room, so this only needs to cover a long session.
const URL_VALIDITY = 7 * 24 * 60 * 60 * 1000;
// Acceptable burst per person: 10 messages every 10 s.
const BURST = { capacity: 10, refillMs: 1000 };

// Links outside ```code```; YouTube has its own player on the client.
const LINK = /\bhttps?:\/\/[^\s<>"']+/i;
const FROM_YOUTUBE = /^https?:\/\/(?:[\w-]+\.)?(?:youtube\.com|youtu\.be)\//i;
function linkToPreview(text) {
  const withoutCode = text.replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`/g, " ");
  const url = LINK.exec(withoutCode)?.[0]?.replace(/[.,;:!?)\]}'"]+$/, "");
  return url && !FROM_YOUTUBE.test(url) ? url : null;
}

function readPreview(raw) {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * @param {object} deps
 * @param {((url: string) => Promise<object|null>) | null} [deps.fetchPreview]
 *   who fetches a link preview (preview.js); null disables previews
 */
export function createChatService({
  repository,
  storage,
  signer,
  rooms,
  days,
  fetchPreview = null,
  canModerate = () => false,
  canPin = () => true,
  // Per-room permissions: who can read/enter and who can write. In local mode
  // both are always true; in published mode the server answers, since it knows
  // the @all exceptions, roles, and accounts.
  canAccess = () => true,
  canChat = () => true,
  canRead = () => true,
  canAttach = () => true,
  canEmbed = () => true,
  canMentionAll = () => true,
  /*
   * Who was mentioned in a text message. Chat knows neither accounts nor
   * presence: it only hands `{ id, room, text, author, authorAccount }` to whoever
   * can resolve that (the server). `null` disables mention notices.
   */
  mention = null,
  now = Date.now,
}) {
  const buckets = new WeakMap();

  const toClient = (row) => {
    // A bot is not an account: the flag is stored on the item, and the client
    // uses it for the badge.
    const authorIsBot = Boolean(row.autor_bot);
    if (row.excluida_em)
      return {
        id: row.id,
        author: row.autor,
        authorId: row.autor_conta ?? null,
        authorIsBot: authorIsBot,
        createdAt: row.criada_em,
        deletedAt: row.excluida_em,
      };
    return {
      id: row.id,
      author: row.autor,
      authorId: row.autor_conta ?? null,
      authorIsBot: authorIsBot,
      kind:
        row.tipo === "texto"
          ? "text"
          : row.tipo === "arquivo"
            ? "file"
            : row.tipo === "voz"
              ? "voice"
              : row.tipo,
      messageText: row.texto ?? null,
      createdAt: row.criada_em,
      pinnedAt: row.fixada_em ?? null,
      pinnedBy: row.fixada_por ?? null,
      preview: readPreview(row.previa),
      attachment: row.arquivo_id
        ? {
            fileName: row.arquivo_nome,
            mime: row.arquivo_mime,
            size: row.arquivo_tamanho,
            url: fileUrl(row.arquivo_id),
          }
        : null,
    };
  };

  function fileUrl(fileId) {
    const { exp, sig } = signer.sign(fileId, URL_VALIDITY);
    return `/chat/arquivos/${fileId}?exp=${exp}&sig=${sig}`;
  }

  // Who can read a room's chat without being in it (read-only, passwordless rooms).
  const viewers = new Map();
  const peeking = new WeakMap();
  // Who receives channel chat by subscription — this is how a bot hears rooms
  // the panel has allowed. Unlike `espiando`, several rooms per socket are
  // involved, and none of them becomes a write target.
  const watchers = new Map();
  const watching = new WeakMap();

  /**
   * Who receives what happens in a room: members, read-only spectators, and
   * subscribers.
   */
  const recipients = (code) =>
    new Set([
      ...rooms.members(code),
      ...(viewers.get(code) ?? []),
      ...(watchers.get(code) ?? []),
    ]);

  const toRoom = (code, message) => {
    for (const who of recipients(code)) rooms.send(who, message);
  };

  /**
   * The room the person is writing in: **the one they opened** (the text room in
   * the center, or another room's chat in the drawer), because that is what is on
   * screen; without that, the room they are in. It used to be the opposite —
   * someone in a call who opened another room's chat wrote in their own, and the
   * message appeared in the wrong place.
   */
  const chatRoom = (socket) =>
    peeking.get(socket) ?? rooms.roomOf(socket) ?? null;

  function stopPeeking(socket) {
    const room = peeking.get(socket);
    if (!room) return;
    peeking.delete(socket);
    viewers.get(room)?.delete(socket);
  }

  function stopWatching(socket) {
    for (const room of watching.get(socket) ?? [])
      watchers.get(room)?.delete(socket);
    watching.delete(socket);
  }

  const reject = (socket, reason) =>
    rooms.send(socket, { type: "chat:error", message: reason });

  function withinBurst(socket) {
    const moment = now();
    const bucket = buckets.get(socket) ?? { tokens: BURST.capacity, at: moment };
    bucket.tokens = Math.min(
      BURST.capacity,
      bucket.tokens + (moment - bucket.at) / BURST.refillMs,
    );
    bucket.at = moment;
    buckets.set(socket, bucket);
    if (bucket.tokens < 1) return false;
    bucket.tokens -= 1;
    return true;
  }

  async function publish(socket, fields, localId, sendRoom = chatRoom(socket)) {
    const row = {
      id: randomUUID(),
      sala: sendRoom,
      autor: socket.name,
      // The account that owns the message does not change when the nickname changes.
      autor_conta: socket.conta?.id ?? socket.user?.id ?? null,
      // Bot has no account: the flag is recorded for the badge on the client.
      autor_bot: socket.conta?.bot ? 1 : 0,
      criada_em: now(),
      fixada_em: null,
      fixada_por: null,
      texto: null,
      arquivo_id: null,
      arquivo_nome: null,
      arquivo_mime: null,
      arquivo_tamanho: null,
      ...fields,
    };
    await repository.insert(row);
    const message = toClient(row);
    for (const who of recipients(row.sala))
      rooms.send(who, {
        type: "chat:message",
        // The room goes in the envelope: a subscriber (the bot) receives several
        // channels and needs to know which room each message belongs to.
        room: row.sala,
        message,
        // Only the sender recognizes the local ID, to replace the "sending" state.
        ...(who === socket && localId ? { idLocal: localId } : {}),
      });
    // Mentions also notify outside the room (another call, or none), so they do
    // not go through the recipient list: the server resolves them.
    if (mention && row.tipo === "texto" && row.texto)
      void mention({
        id: row.id,
        room: row.sala,
        text: row.texto,
        author: row.autor,
        authorAccount: row.autor_conta ?? null,
      }).catch((error) =>
        console.warn("[chat] mention notice failed:", error.message),
      );
    return message;
  }

  /** Rules for a text posted in a room — the same for the screen and the bot. */
  async function sendTextToRoom(socket, room, text, localId) {
    if (!room) return reject(socket, "Entre numa sala para escrever.");
    if (!canChat(socket, room))
      return reject(socket, "Você não pode enviar mensagens nesta sala.");
    const clean = typeof text === "string" ? text.trim() : "";
    if (!clean || clean.length > MAX_CHARACTERS)
      return reject(socket, `Mensagens vão de 1 a ${MAX_CHARACTERS} caracteres.`);
    if (!withinBurst(socket))
      return reject(socket, "Calma: muitas mensagens seguidas.");
    if (/(^|[^\w@])@todos\b/i.test(clean) && !canMentionAll(socket, room))
      return reject(socket, "Você não pode mencionar @todos nesta sala.");
    const message = await publish(socket, { tipo: "texto", texto: clean }, localId, room);
    // The preview comes later, without holding back the message: searching for a page takes
    // time, and the conversation doesn't wait.
    const link = fetchPreview && canEmbed(socket, room) && linkToPreview(clean);
    if (link) void attachPreview(room, message.id, link);
    return message;
  }

  async function attachPreview(room, id, link) {
    try {
      const preview = await fetchPreview(link);
      if (!preview) return;
      await repository.setPreview(id, preview);
      toRoom(room, { type: "chat:preview", id, preview });
    } catch (cause) {
      console.warn("[chat] link preview failed:", cause.message);
    }
  }

  async function deleteFilesOf(rows) {
    await Promise.all(
      rows.filter((row) => row.arquivo_id).map((row) => storage.delete(row.arquivo_id)),
    );
  }

  return {
    /**
     * `requestedRoom` only applies to someone spying on that room; without it, this
     * is the chat of the room the person is in — and someone who just joined is
     * no longer a spectator.
     */
    async history(socket, before, requestedRoom) {
      let room = rooms.roomOf(socket);
      if (requestedRoom && requestedRoom !== room) {
        if (peeking.get(socket) !== requestedRoom)
          return reject(socket, "Abra o chat da sala antes de pedir as mensagens.");
        room = requestedRoom;
      } else if (room) stopPeeking(socket);
      if (!room) return reject(socket, "Entre numa sala para ver o chat.");
      if (!canRead(socket, room))
        return reject(socket, "Você não pode ler o histórico desta sala.");
      const { rows, hasMore } = await repository.list(room, {
        before: Number(before) || null,
        limit: PAGE_SIZE,
      });
      // Only the first page includes pinned items; later pages are just scrolling.
      const pinned = before ? [] : await repository.pinned(room);
      rooms.send(socket, {
        type: "chat:history",
        room,
        before: before ?? null,
        messages: rows.reverse().map(toClient),
        pinned: pinned.map(toClient),
        hasMore,
      });
    },

    /**
     * Starts reading a room's chat without joining. Passwordless rooms only;
     * read-only. `passwordChecked` is used by the text room, whose password the
     * server has already validated before opening the channel.
     */
    async peek(socket, code, { passwordChecked = false } = {}) {
      const room = String(code ?? "").toUpperCase().slice(0, 8);
      if (!room || !rooms.existingRooms().includes(room)) return reject(socket, "Sala não encontrada.");
      if (!canAccess(socket, room))
        return reject(socket, "Você não tem acesso a esta sala.");
      if (!passwordChecked && rooms.isRoomProtected?.(room))
        return reject(socket, "Esta sala tem senha: entre para ver o chat.");
      stopPeeking(socket);
      peeking.set(socket, room);
      if (!viewers.has(room)) viewers.set(room, new Set());
      viewers.get(room).add(socket);
      await this.history(socket, null, room);
    },

    stopPeeking,
    chatRoomOf: chatRoom,

    /**
     * Socket closed: removes it from the recipient list (reading and subscription).
     */
    onDisconnect(socket) {
      stopPeeking(socket);
      stopWatching(socket);
    },

    async sendText(socket, text, localId) {
      return sendTextToRoom(
        socket,
        chatRoom(socket),
        text,
        typeof localId === "string" ? localId.slice(0, 64) : null,
      );
    },

    /**
     * Writes to a chosen channel without going through the "room open on screen"
     * path. This is the bot path (`POST /api/bots/channels/:code/messages` and
     * the gateway's `mensagem` action): the caller checks the channel scope.
     */
    async sendTextTo(socket, code, text) {
      const room = String(code ?? "").toUpperCase().slice(0, 8);
      if (!room || !rooms.existingRooms().includes(room))
        return reject(socket, "Sala não encontrada.");
      return sendTextToRoom(socket, room, text, null);
    },

    /**
     * Read subscription across several channels — the bot listens to channels the
     * panel has allowed without joining any. Returns those that exist and are
     * accessible.
     */
    watch(socket, codes) {
      stopWatching(socket);
      const subscribers = new Set();
      for (const rawValue of codes ?? []) {
        const room = String(rawValue ?? "").toUpperCase().slice(0, 8);
        if (!room || !rooms.existingRooms().includes(room)) continue;
        if (!canAccess(socket, room) || !canRead(socket, room)) continue;
        subscribers.add(room);
        if (!watchers.has(room)) watchers.set(room, new Set());
        watchers.get(room).add(socket);
      }
      watching.set(socket, subscribers);
      return [...subscribers];
    },

    stopWatching,

    /**
     * History of a channel by code (the bot requests it without entering the room).
     */
    async historyOf(socket, code, { before = null } = {}) {
      const room = String(code ?? "").toUpperCase().slice(0, 8);
      if (!room || !rooms.existingRooms().includes(room))
        return { erro: "Sala não encontrada." };
      if (!canAccess(socket, room)) return { erro: "Sem acesso a esta sala." };
      if (!canRead(socket, room)) return { erro: "Sem acesso ao histórico desta sala." };
      const { rows, hasMore } = await repository.list(room, {
        before: Number(before) || null,
        limit: PAGE_SIZE,
      });
      return {
        sala: room,
        mensagens: rows.reverse().map(toClient),
        temMais: hasMore,
      };
    },

    /**
     * An already stored file becomes an item in the sender's room. Returns null
     * when the room no longer accepts messages from that person (permission
     * changed during the upload): the caller responds 403 and deletes the file.
     */
    publishFile(socket, fields) {
      return this.publishFileTo(socket, chatRoom(socket), fields);
    },

    /**
     * File (or voice audio) in a channel by code — the bot path, which has no
     * "room open on screen". The permission is the same as on screen.
     */
    publishFileTo(socket, room, { fileId, name, mime, size, kind, localId = null }) {
      if (!room || !canChat(socket, room) || !canAttach(socket, room)) return null;
      return publish(
        socket,
        {
          tipo: kind === "voz" ? "voz" : "arquivo",
          arquivo_id: fileId,
          arquivo_nome: name,
          arquivo_mime: mime,
          arquivo_tamanho: size,
        },
        localId,
        room,
      );
    },

    /**
     * The same question as `canChat`, by code (used before upload).
     */
    canChatIn: (socket, room) => Boolean(room) && canChat(socket, room),

    /** Uploading also requires the room's attachment permission. */
    canAttachIn: (socket, room) =>
      Boolean(room) && canChat(socket, room) && canAttach(socket, room),

    /**
     * HTTP calls this before accepting the body: there is no point uploading
     * something that will be refused.
     */
    canChatHere: (socket) => {
      const room = chatRoom(socket);
      return Boolean(room) && canChat(socket, room);
    },

    canAttachHere: (socket) => {
      const room = chatRoom(socket);
      return Boolean(room) && canChat(socket, room) && canAttach(socket, room);
    },

    async deleteMessage(socket, id) {
      return this.deleteIn(socket, chatRoom(socket), id);
    },

    /**
     * Deletes an item from a channel by code — the bot path, which has no
     * "room open on screen". The owner rule is the same: the account decides,
     * and the name breaks ties for accounts that do not exist (guests) and old
     * messages.
     */
    async deleteIn(socket, code, id) {
      const room = String(code ?? "").toUpperCase().slice(0, 8) || null;
      const row = room && (await repository.get(String(id ?? "")));
      // Item from another room or already deleted: does not confirm that it exists.
      if (!row || row.sala !== room || row.excluida_em)
        return reject(socket, "Mensagem não encontrada.");
      const myAccount = socket.conta?.id ?? socket.user?.id ?? null;
      const mine = row.autor_conta
        ? row.autor_conta === myAccount
        : row.autor === socket.name;
      if (!mine && !canModerate(socket, room))
        return reject(socket, "Só quem enviou pode excluir esta mensagem.");
      const deletedAt = now();
      // First remove the database reference: if storage fails, orphan cleanup
      // deletes the file later; the file is never left accessible.
      await repository.deleteMessage(row.id, deletedAt);
      if (row.arquivo_id) await storage.delete(row.arquivo_id);
      toRoom(room, {
        type: "chat:deleted",
        room,
        message: toClient({ ...row, excluida_em: deletedAt }),
      });
      return { id: row.id };
    },

    async pin(socket, id, pin) {
      const room = chatRoom(socket);
      const row = room && (await repository.get(String(id ?? "")));
      // An item from another room is treated as nonexistent: it does not even
      // confirm that it exists.
      if (!row || row.sala !== room) return reject(socket, "Mensagem não encontrada.");
      if (!canPin(socket, room))
        return reject(socket, "Só quem modera pode fixar mensagens.");
      const pinnedAt = pin ? now() : null;
      const pinnedBy = pin ? socket.name : null;
      await repository.setPinned(row.id, pinnedAt, pinnedBy);
      toRoom(room, {
        type: "chat:pinned",
        room,
        message: toClient({ ...row, fixada_em: pinnedAt, fixada_por: pinnedBy }),
      });
    },

    /**
     * Who can download a file: only whoever has the signed URL.
     */
    async fileToDownload(fileId) {
      return repository.getByFile(fileId);
    },

    async onRoomRemoved(code) {
      for (const who of viewers.get(code) ?? []) peeking.delete(who);
      viewers.delete(code);
      for (const who of watchers.get(code) ?? [])
        watching.get(who)?.delete(code);
      watchers.delete(code);
      await deleteFilesOf(await repository.deleteFromRoom(code));
    },

    /**
     * Removes every message (and attachment) a person left, across all rooms. Used when
     * an IP ban erases what the account did on the server.
     */
    async purgeAuthor({ accountId = null, name = null } = {}) {
      const rows = await repository.deleteByAuthor({ accountId, name });
      if (!rows.length) return 0;
      await deleteFilesOf(rows);
      for (const [room, list] of Map.groupBy(rows, (row) => row.sala))
        toRoom(room, {
          type: "chat:removed",
          room,
          ids: list.map((row) => row.id),
        });
      return rows.length;
    },

    /**
     * Expired, unpinned items disappear along with their files.
     */
    async clean() {
      if (!days) return;
      const expired = await repository.deleteExpired(now() - days * 86_400_000);
      await deleteFilesOf(expired);
      const byRoom = Map.groupBy(expired, (row) => row.sala);
      for (const [roomCode, rows] of byRoom)
        toRoom(roomCode, {
          type: "chat:removed",
          room: roomCode,
          ids: rows.map((row) => row.id),
        });
    },

    /**
     * On startup: created rooms do not survive a restart, and neither does their
     * chat. Then the reverse path — a stored file that no item references
     * (database swapped, crash between writing the file and the item). Normal
     * cleanup starts from the database and would never see those.
     */
    async cleanOrphans() {
      await deleteFilesOf(await repository.deleteOutside(rooms.existingRooms()));
      const stored = [];
      for await (const id of storage.list()) stored.push(id);
      // In batches: a list of thousands of ids in a single query exceeds SQLite's
      // parameter limits.
      for (let start = 0; start < stored.length; start += 500) {
        const batch = stored.slice(start, start + 500);
        const used = await repository.referencedFiles(batch);
        await Promise.all(batch.filter((id) => !used.has(id)).map((id) => storage.delete(id)));
      }
    },
  };
}
