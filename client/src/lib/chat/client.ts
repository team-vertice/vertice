// The client-side chat: speaks protocol `chat:*` over the channel
// flag that already exists and uploads files by HTTP. It just depends on the interface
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

interface ChatLink {
  canal: ChatChannel;
  meuNome: () => string;
  /**
 * Server address HTTP, without slash at the end.
 */
  servidor: () => string;
}

let link: ChatLink | null = null;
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
export function connectChat(newItem: ChatLink): () => void {
  link = newItem;
  const chat = () => useChat.getState();
  const desligar = newItem.canal.aoReceber((message) => {
    switch (message.type) {
      case "room-joined":
        chat().entrarNaSala(message.room.code);
        requestHistory();
        return;
      case "room-created":
        // Text room created: the server already opens the channel (`sala-aberta`), but
        // the history arrives first — the local selection needs to be ready.
        if (message.tipo === "texto") {
          chat().espiarSala(message.code);
          chat().fechar();
        }
        return;
      case "retomado": {
        // Messages may have arrived during the fall: ask for everything again.
        const aberta = useCall.getState().salaDeTexto;
        if (aberta && chat().sala === aberta.code) {
          // Text room: reopen the channel (the reading session died with the
          // connection) with the password that has already been used.
          chat().definirCarregando(true);
          link?.canal.enviar({
            type: "sala:abrir",
            code: aberta.code,
            password: textPasswords.get(aberta.code),
          });
        } else if (chat().deFora && chat().sala) {
          link?.canal.enviar({ type: "chat:espiar", sala: chat().sala! });
          chat().definirCarregando(true);
        } else requestHistory();
        return;
      }
      case "rooms": {
        // The room I only read in disappeared from the list: there is nothing left to read.
        const text = useCall.getState().salaDeTexto;
        if (text && !message.rooms.some((r) => r.code === text.code)) {
          useCall.getState().definirSalaDeTexto(null);
          if (chat().deFora) stopPeeking();
          return;
        }
        if (chat().deFora && !message.rooms.some((r) => r.code === chat().sala)) stopPeeking();
        return;
      }
      case "chat:historico":
        chat().aplicarHistorico(message);
        return;
      case "chat:mensagem":
        chat().receber(message.mensagem, {
          idLocal: message.idLocal,
          deOutraPessoa: message.mensagem.autor !== newItem.meuNome(),
        });
        notifyIfNeeded(message.mensagem);
        return;
      // Mention: the server notifies you directly of who has been tagged, in any room.
      case "chat:mencao":
        notifyMention(message);
        return;
      case "chat:fixacao":
        chat().aplicarFixacao(message.mensagem);
        return;
      case "chat:excluida":
        chat().aplicarExclusao(message.mensagem);
        return;
      case "chat:previa":
        chat().aplicarPrevia(message.id, message.previa);
        return;
      case "chat:removidas":
        chat().remover(message.ids);
        return;
      case "chat:erro":
        chat().definirAviso(translateServerMessage(message.message));
        return;
      // Crashes when opening a text room: local selection cannot stay
      // pointing to a room that the server did not open.
      case "senha-necessaria":
      case "sala:erro":
        if (message.texto) {
          chat().entrarNaSala(null);
          chat().fechar();
        }
        return;
      case "acesso-negado":
        if (chat().deFora && chat().sala === message.code) {
          chat().entrarNaSala(null);
          chat().fechar();
        }
        return;
    }
  });
  return () => {
    desligar();
    if (link === newItem) link = null;
  };
}

/**
 * She left the room: her chat disappears from the screen.
 */
export function leaveChat(): void {
  if (useChat.getState().deFora) link?.canal.enviar({ type: "chat:parar-de-espiar" });
  useChat.getState().entrarNaSala(null);
  useChat.getState().fechar();
}

/**
 * Open a text room in the center: read and write without joining the call. The
 * server checks access/password and responds `sala-aberta`.
 */
export function openTextRoom(codigo: string, password?: string): void {
  const room = useCall.getState().salas.find((item) => item.code === codigo);
  if (!room || room.tipo !== "texto") return;
  if (password) textPasswords.set(codigo, password);
  useCall.getState().fecharPedidoDeSenha();
  // The history is only included if the room is already chosen on the client's side.
  useChat.getState().espiarSala(codigo);
  useChat.getState().fechar();
  link?.canal.enviar({ type: "sala:abrir", code: codigo, password: password });
}

/**
 * Closes the text room and returns the chat to the voice room (if there is one).
 */
export function closeTextRoom(): void {
  const call = useCall.getState();
  if (!call.salaDeTexto) return;
  call.definirSalaDeTexto(null);
  const voice = call.sala?.code ?? null;
  // Without a voice room, the chat will no longer have a room at all — and the drawer will not
  // reappears showing the channel you just closed.
  if (useChat.getState().deFora) link?.canal.enviar({ type: "chat:parar-de-espiar" });
  useChat.getState().entrarNaSala(voice);
  if (voice) requestHistory();
  else useChat.getState().fechar();
}

/**
 * Open a room's chat without joining the call: read and write, only where the server
 * leaves (rooms without password). The room the person is already in opens the normal chat.
 */
export function peekChat(codigo: string): void {
  const call = useCall.getState();
  // The drawer takes the place of the text room, if there was one open: the panel
  // central and the drawer show different chats, and the central one would have the
  // wrong (the title of one and the messages of the other).
  if (call.salaDeTexto) call.definirSalaDeTexto(null);
  if (call.sala?.code === codigo) {
    // It's the room I'm in: her chat instead of any outside reading.
    if (useChat.getState().deFora) stopPeeking();
    useChat.getState().abrir();
    return;
  }
  useChat.getState().espiarSala(codigo);
  link?.canal.enviar({ type: "chat:espiar", sala: codigo });
}

/**
 * End reading from outside: return to the chat room the person is in, or,
 * If it's not in any, close the drawer.
 */
export function stopPeeking(): void {
  link?.canal.enviar({ type: "chat:parar-de-espiar" });
  const minha = useCall.getState().sala?.code ?? null;
  useChat.getState().entrarNaSala(minha);
  if (minha) requestHistory();
  else useChat.getState().fechar();
}

/**
 * Close the drawer: those who were just reading from the outside also stop reading.
 */
export function closeChat(): void {
  if (useChat.getState().deFora) stopPeeking();
  useChat.getState().fechar();
}

export function requestHistory(antesDe?: number): void {
  const { deFora, sala: room } = useChat.getState();
  if (antesDe) useChat.getState().definirCarregando(true);
  const lendo = deFora && room ? { sala: room } : {};
  link?.canal.enviar(antesDe ? { type: "chat:historico", antesDe, ...lendo } : { type: "chat:historico", ...lendo });
}

export function loadOlder(): void {
  const primeira = useChat.getState().mensagens[0];
  if (primeira) requestHistory(primeira.criadaEm);
}

export function sendText(text: string): void {
  const clean = text.trim();
  if (!clean) return;
  link?.canal.enviar({ type: "chat:enviar", texto: clean, idLocal: newLocalId() });
}

export function pin(id: string, pin: boolean): void {
  link?.canal.enviar({ type: "chat:pin", id, pin: pin });
}

/**
 * Only the person who sent it can request deletion; the server confirms the permission.
 */
export function deleteMessage(id: string): void {
  link?.canal.enviar({ type: "chat:deleteMessage", id });
}

/**
 * The URL that comes from the server is relative to it, not the page.
 */
export function fileUrl(relativa: string): string {
  return `${link?.servidor() ?? ""}${relativa}`;
}

/**
 * Upload a file (or a voice recording) to the room. Progress appears in
 * drawer as "sending" item; When the server announces the message, it
 * replaces the pending with the local id.
 */
export function uploadFile(
  file: Blob,
  name: string,
  tipo: Exclude<ChatItemType, "texto"> = "arquivo",
): Promise<void> {
  const chat = useChat.getState();
  const idLocal = newLocalId();
  chat.adicionarPendente(idLocal, name);
  const atual = link;
  if (!atual?.canal.token) {
    chat.falhar(idLocal, i18n.t("chat.errors.offline"));
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const pedido = new XMLHttpRequest();
    pedido.open("POST", `${atual.servidor()}/chat/arquivos`);
    pedido.setRequestHeader("Authorization", `Bearer ${atual.canal.token}`);
    pedido.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    pedido.setRequestHeader("X-Vertice-Nome", encodeURIComponent(name));
    pedido.setRequestHeader("X-Vertice-Tipo", tipo);
    pedido.setRequestHeader("X-Vertice-Id-Local", idLocal);
    pedido.upload.onprogress = (event) => {
      if (event.lengthComputable)
        useChat.getState().progredir(idLocal, event.loaded / event.total);
    };
    pedido.onload = () => {
      if (pedido.status !== 201) {
        let motivo = i18n.t("chat.errors.upload");
        try {
          const error = JSON.parse(pedido.responseText).erro as
            | string
            | undefined;
          if (error) motivo = translateServerMessage(error);
        } catch {
          /*
 * disembodied response
 */
        }
        useChat.getState().falhar(idLocal, motivo);
      }
      // If successful, the person who removes the pendant announces the message in the room.
      resolve();
    };
    pedido.onerror = () => {
      useChat
        .getState()
        .falhar(idLocal, i18n.t("chat.errors.connectionLost"));
      resolve();
    };
    pedido.send(file);
  });
}
