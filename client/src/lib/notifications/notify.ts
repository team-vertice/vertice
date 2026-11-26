// Combine the rule (when to notify) with the delivery (how to notify). In the installed app
// notification is that of the Vertex; in the browser, the system one, if allowed.
import { i18n } from "@/i18n";
import { playNotice } from "@/lib/audio/notices";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import {
  nativeNotificationsAvailable,
  notifyNative,
  requestNativeNotificationPermission,
} from "@/lib/native/notifications";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import { useNotifications } from "@/stores/notifications";
import type { ChatMessage } from "@/types/chat";
import { shouldNotify, mentionsAny } from "./rules";

function tocarSom(): void {
  const { notificationSound, deafened } = useAudio.getState();
  // deafened, the sound is silent along with the voices; the card keeps appearing.
  if (deafened) return;
  void playNotice("notification", notificationSound);
}

/**
 * The app card (when installed) or system notification.
 */
function entregar(
  title: string,
  body: string,
  room: { code: string; name: string },
  type: "message" | "mention",
  author: string,
): void {
  useNotifications.getState().add({
    type,
    title: author,
    body,
    room: { code: room.code, name: room.name },
    authorName: author,
  });
  const ponte = getDesktopBridge();
  if (ponte?.notificar) {
    tocarSom();
    ponte.notificar({ titulo: title, corpo: body, sala: room.name, codigoDaSala: room.code });
    return;
  }
  if (nativeNotificationsAvailable()) {
    const { notificationSound, deafened } = useAudio.getState();
    void notifyNative(
      title,
      body,
      room.code,
      notificationSound && !deafened,
    ).then((shown) => {
      // If Android refused the notification, at least the app sound remains.
      if (!shown) tocarSom();
    });
    return;
  }
  tocarSom();
  if (typeof Notification === "undefined" || Notification.permission !== "granted")
    return;
  // Change: the sound was already that of the app, and the system notification does not add anything else.
  const notice = new Notification(title, { body: body, tag: room.code, silent: true });
  notice.onclick = () => {
    window.focus();
    notice.close();
  };
}

/**
 * What arrives at `chat:mencao`: who scored, from which room and the text.
 */
export interface MencaoRecebida {
  id: string;
  de: string;
  sala: { code: string; name: string };
  texto: string;
}

export function notifyIfNeeded(message: ChatMessage): void {
  if (!useAudio.getState().notifications) return;
  const { name, room, participants: participantes, profile: perfil } = useCall.getState();
  const chat = useChat.getState();
  // Only what comes from the room I'm in, or what arrived in the chat I'm reading.
  if (!room || chat.sala !== room.code) return;
  // Mention of me, in an account, is notified by the server (`chat:mencao`), who knows
  // where I am and deliver the notice even outside this room. It wouldn't duplicate here.
  // The guest does not have his own `@`: for him the usual path is valid.
  const meuHandle = perfil?.userName ?? null;
  if (
    perfil?.id &&
    message.texto &&
    mentionsAny(message.texto, [name, meuHandle])
  )
    return;
  const names = participantes.map((p) => p.name);
  const ok = shouldNotify({
    myName: name,
    myNames: [meuHandle],
    author: message.autor,
    text: message.texto,
    participants: names,
    readingThisChat: chat.aberto,
  });
  if (!ok) return;
  const menciona = Boolean(
    message.texto && mentionsAny(message.texto, [name, meuHandle]),
  );
  const title = menciona
    ? i18n.t("notifications.mentioned", { autor: message.autor })
    : message.autor;
  entregar(
    title,
    message.texto ?? i18n.t("notifications.sentFile"),
    room,
    menciona ? "mention" : "message",
    message.autor,
  );
}

/**
 * Mention warning: the server sends `chat:mencao` to whoever was tagged,
 * wherever you are — another call, no room, just the app open. Here
 * all that’s left is the delivery (sound + app card or system notification).
 */
export function notifyMention({ de, sala: room, texto: text }: MencaoRecebida): void {
  if (!useAudio.getState().notifications) return;
  entregar(
    i18n.t("notifications.mentioned", { autor: de }),
    text,
    room,
    "mention",
    de,
  );
}

/**
 * Asks browser for permission once (only works within one click).
 */
export async function pedirPermissaoDeNotificacao(): Promise<void> {
  if (getDesktopBridge()?.notificar) return;
  if (nativeNotificationsAvailable()) {
    await requestNativeNotificationPermission();
    return;
  }
  if (typeof Notification === "undefined" || Notification.permission !== "default") return;
  await Notification.requestPermission();
}
