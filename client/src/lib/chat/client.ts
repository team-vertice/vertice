// The client-side chat: speaks protocol `chat:*` over the channel
// flag that already exists and uploads files by HTTP. It only depends on the interface
// channel — not the runtime, not WebRTC, not the audio.
import { i18n } from "@/i18n";
import { translateServerMessage } from "@/lib/serverMessages";
import { notifyMention, notifyIfNeeded } from "@/lib/notifications/notify";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import type { ChatItemType } from "@/types/chat";
import type { ClientMessage, ServerMessage } from "@/types/signaling-internal";

export interface ChatChannel {
  aoReceber: (listener: (message: ServerMessage) => void) => () => void;
  enviar: (message: ClientMessage) => void;
  /**
 * Current session token; authenticates the upload.
 */
  readonly token: string | null;
}

interface ChatConnection {
  channel: ChatChannel;
  myName: () => string;
  /**
 * Server address HTTP, without slash at the end.
 */
  server: () => string;
}

let connection: ChatConnection | null = null;
/**
 * Passwords for text rooms opened this session, to reopen after an outage.
 */
const textPasswords = new Map<string, string>();

const newLocalId = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

/**
 * Connect chat to the channel. Entering a room (or returning to it after a fall)
 * reloads history; the rest are the `chat:*` messages.
 */
export function connectChat(newConnection: ChatConnection): () => void {
  connection = newConnection;
  const chat = () => useChat.getState();
  const disconnect = newConnection.channel.aoReceber((message) => {
    switch (message.type) {
      case "room-joined":
        chat().joinRoom(message.room.code);
        requestHistory();
        return;
      case "room-created":
        // Text room created: the server already opens the channel (`sala-aberta`), but
        // the history arrives first — the local selection needs to be ready.
        if (message.tipo === "texto") {
          chat().peekRoom(message.code);
          chat().closeChat();
        }
        return;
      case "retomado": {
        // Messages may have arrived during the fall: ask for everything again.
        const openRoom = useCall.getState().textRoom;
        if (openRoom && chat().room === openRoom.code) {
          // Text room: reopen the channel (the reading session died with the
          // connection) with the password that has already been used.
          chat().setLoading(true);
          connection?.channel.enviar({
            type: "sala:abrir",
            code: openRoom.code,
            password: textPasswords.get(openRoom.code),
          });
        } else if (chat().outside && chat().room) {
          connection?.channel.enviar({ type: "chat:espiar", sala: chat().room! });
          chat().setLoading(true);
        } else requestHistory();
        return;
      }
      case "rooms": {
        // The room I only read in disappeared from the list: there is nothing left to read.
        const textRoom = useCall.getState().textRoom;
        if (textRoom && !message.rooms.some((r) => r.code === textRoom.code)) {
          useCall.getState().setTextRoom(null);
          if (chat().outside) stopPeeking();
          return;
        }
        if (chat().outside && !message.rooms.some((r) => r.code === chat().room)) stopPeeking();
        return;
      }
      case "chat:historico":
        chat().applyHistory(message);
        return;
      case "chat:mensagem":
        chat().receive(message.mensagem, {
          idLocal: message.idLocal,
          fromOtherPerson: message.mensagem.autor !== newConnection.myName(),
        });
        notifyIfNeeded(message.mensagem);
        return;
      // Mention: the server notifies you directly of who has been tagged, in any room.
      case "chat:mencao":
        notifyMention(message);
        return;
      case "chat:fixacao":
        chat().applyPin(message.mensagem);
        return;
      case "chat:excluida":
        chat().applyDeletion(message.mensagem);
        return;
      case "chat:previa":
        chat().applyPreview(message.id, message.previa);
        return;
      case "chat:removidas":
        chat().remove(message.ids);
        return;
      case "chat:erro":
        chat().setNotice(translateServerMessage(message.message));
        return;
      // Crashes when opening a text room: local selection cannot stay
      // pointing to a room that the server did not open.
      case "senha-necessaria":
      case "sala:erro":
        if (message.texto) {
          chat().joinRoom(null);
          chat().closeChat();
        }
        return;
      case "acesso-negado":
        if (chat().outside && chat().room === message.code) {
          chat().joinRoom(null);
          chat().closeChat();
        }
        return;
    }
  });
  return () => {
    disconnect();
    if (connection === newConnection) connection = null;
  };
}

/**
 * She left the room: her chat disappears from the screen.
 */
export function leaveChat(): void {
  if (useChat.getState().outside) connection?.channel.enviar({ type: "chat:parar-de-espiar" });
  useChat.getState().joinRoom(null);
  useChat.getState().closeChat();
}

/**
 * Open a text room in the center: read and write without joining the call. The
 * server checks access/password and responds `sala-aberta`.
 */
export function openTextRoom(code: string, password?: string): void {
  const room = useCall.getState().rooms.find((item) => item.code === code);
  if (!room || room.tipo !== "texto") return;
  if (password) textPasswords.set(code, password);
  useCall.getState().closePasswordPrompt();
  // The history is only included if the room is already chosen on the client's side.
  useChat.getState().peekRoom(code);
  useChat.getState().closeChat();
  connection?.channel.enviar({ type: "sala:abrir", code, password });
}

/**
 * Closes the text room and returns the chat to the voice room (if there is one).
 */
export function closeTextRoom(): void {
  const call = useCall.getState();
  if (!call.textRoom) return;
  call.setTextRoom(null);
  const voiceRoom = call.room?.code ?? null;
  // Without a voice room, the chat will no longer have a room at all — and the drawer will not
  // reappear showing the channel you just closed.
  if (useChat.getState().outside) connection?.channel.enviar({ type: "chat:parar-de-espiar" });
  useChat.getState().joinRoom(voiceRoom);
  if (voiceRoom) requestHistory();
  else useChat.getState().closeChat();
}

/**
 * Open a room's chat without joining the call: read and write, only where the server
 * allows (rooms without password). The room the person is already in opens the normal chat.
 */
export function peekChat(code: string): void {
  const call = useCall.getState();
  // The drawer takes the place of the text room, if there was one open: the panel
  // central and the drawer show different chats, and the central one would have the
  // wrong (the title of one and the messages of the other).
  if (call.textRoom) call.setTextRoom(null);
  if (call.room?.code === code) {
    // It's the room I'm in: its chat instead of any outside reading.
    if (useChat.getState().outside) stopPeeking();
    useChat.getState().openChat();
    return;
  }
  useChat.getState().peekRoom(code);
  connection?.channel.enviar({ type: "chat:espiar", sala: code });
}

/**
 * End reading from outside: return to the chat room the person is in, or,
 * if they are not in any, close the drawer.
 */
export function stopPeeking(): void {
  connection?.channel.enviar({ type: "chat:parar-de-espiar" });
  const currentRoom = useCall.getState().room?.code ?? null;
  useChat.getState().joinRoom(currentRoom);
  if (currentRoom) requestHistory();
  else useChat.getState().closeChat();
}

/**
 * Close the drawer: those who were just reading from the outside also stop reading.
 */
export function closeChat(): void {
  if (useChat.getState().outside) stopPeeking();
  useChat.getState().closeChat();
}

export function requestHistory(before?: number): void {
  const { outside, room } = useChat.getState();
  if (before) useChat.getState().setLoading(true);
  const peeking = outside && room ? { sala: room } : {};
  connection?.channel.enviar(
    before
      ? { type: "chat:historico", antesDe: before, ...peeking }
      : { type: "chat:historico", ...peeking },
  );
}

export function loadOlder(): void {
  const first = useChat.getState().messages[0];
  if (first) requestHistory(first.criadaEm);
}

export function sendText(text: string): void {
  const clean = text.trim();
  if (!clean) return;
  connection?.channel.enviar({ type: "chat:enviar", texto: clean, idLocal: newLocalId() });
}

export function pin(id: string, pin: boolean): void {
  connection?.channel.enviar({ type: "chat:pin", id, pin });
}

/**
 * Only the person who sent it can request deletion; the server confirms the permission.
 */
export function deleteMessage(id: string): void {
  connection?.channel.enviar({ type: "chat:deleteMessage", id });
}

/**
 * The URL that comes from the server is relative to it, not the page.
 */
export function fileUrl(relative: string): string {
  return `${connection?.server() ?? ""}${relative}`;
}

/**
 * Upload a file (or a voice recording) to the room. Progress appears in
 * drawer as "sending" item; when the server announces the message, it
 * replaces the pending with the local id.
 */
export function uploadFile(
  file: Blob,
  name: string,
  type: Exclude<ChatItemType, "texto"> = "arquivo",
): Promise<void> {
  const chat = useChat.getState();
  const idLocal = newLocalId();
  chat.addPending(idLocal, name);
  const current = connection;
  if (!current?.channel.token) {
    chat.fail(idLocal, i18n.t("chat.errors.offline"));
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.open("POST", `${current.server()}/chat/arquivos`);
    request.setRequestHeader("Authorization", `Bearer ${current.channel.token}`);
    request.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    request.setRequestHeader("X-Vertice-Nome", encodeURIComponent(name));
    request.setRequestHeader("X-Vertice-Tipo", type);
    request.setRequestHeader("X-Vertice-Id-Local", idLocal);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable)
        useChat.getState().setProgress(idLocal, event.loaded / event.total);
    };
    request.onload = () => {
      if (request.status !== 201) {
        let reason = i18n.t("chat.errors.upload");
        try {
          const serverError = JSON.parse(request.responseText).erro as
            | string
            | undefined;
          if (serverError) reason = translateServerMessage(serverError);
        } catch {
          /*
 * disembodied response
 */
        }
        useChat.getState().fail(idLocal, reason);
      }
      // If successful, the person who removes the pending announces the message in the room.
      resolve();
    };
    request.onerror = () => {
      useChat
        .getState()
        .fail(idLocal, i18n.t("chat.errors.connectionLost"));
      resolve();
    };
    request.send(file);
  });
}
