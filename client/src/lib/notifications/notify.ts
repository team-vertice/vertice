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

function playSound(): void {
  const { notificationSound, deafened } = useAudio.getState();
  // deafened, the sound is silent along with the voices; the card keeps appearing.
  if (deafened) return;
  void playNotice("notification", notificationSound);
}

/**
 * The app card (when installed) or system notification.
 */
function deliver(
  title: string,
  body: string,
  room: { code: string; roomName?: string; name?: string },
  type: "message" | "mention",
  author: string,
): void {
  useNotifications.getState().add({
    type,
    title: author,
    body,
    room: { code: room.code, name: room.roomName ?? room.name ?? room.code },
    authorName: author,
  });
  const bridge = getDesktopBridge();
  if (bridge?.notificar) {
    playSound();
    bridge.notificar({ titulo: title, corpo: body, sala: room.roomName ?? room.name ?? room.code, codigoDaSala: room.code });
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
      if (!shown) playSound();
    });
    return;
  }
  playSound();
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
 * What arrives at `chat:mention`: who scored, from which room and the text.
 */
export interface ReceivedMention {
  id: string;
  from: string;
  room: { code: string; name: string };
  messageText: string;
}

export function notifyIfNeeded(message: ChatMessage): void {
  if (!useAudio.getState().notifications) return;
  const { name, room, participants, profile } = useCall.getState();
  const chat = useChat.getState();
  // Only what comes from the room I'm in, or what arrived in the chat I'm reading.
  if (!room || chat.room !== room.code) return;
  // Mention of me, in an account, is notified by the server (`chat:mention`), who knows
  // where I am and deliver the notice even outside this room. It wouldn't duplicate here.
  // The guest does not have his own `@`: for him the usual path is valid.
  const myHandle = profile?.userName ?? null;
  if (
    profile?.id &&
    message.messageText &&
    mentionsAny(message.messageText, [name, myHandle])
  )
    return;
  const names = participants.map((p) => p.name);
  const ok = shouldNotify({
    myName: name,
    myNames: [myHandle],
    author: message.author,
    text: message.messageText,
    participants: names,
    readingThisChat: chat.open,
  });
  if (!ok) return;
  const mentions = Boolean(
    message.messageText && mentionsAny(message.messageText, [name, myHandle]),
  );
  const title = mentions
    ? i18n.t("notifications.mentioned", { autor: message.author })
    : message.author;
  deliver(
    title,
    message.messageText ?? i18n.t("notifications.sentFile"),
    room,
    mentions ? "mention" : "message",
    message.author,
  );
}

/**
 * Mention warning: the server sends `chat:mention` to whoever was tagged,
 * wherever you are — another call, no room, just the app open. Here
 * all that’s left is the delivery (sound + app card or system notification).
 */
export function notifyMention({ from: author, room: room, messageText: text }: ReceivedMention): void {
  if (!useAudio.getState().notifications) return;
  deliver(
    i18n.t("notifications.mentioned", { autor: author }),
    text,
    room,
    "mention",
    author,
  );
}

/**
 * Asks browser for permission once (only works within one click).
 */
export async function requestNotificationPermission(): Promise<void> {
  if (getDesktopBridge()?.notificar) return;
  if (nativeNotificationsAvailable()) {
    await requestNativeNotificationPermission();
    return;
  }
  if (typeof Notification === "undefined" || Notification.permission !== "default") return;
  await Notification.requestPermission();
}
