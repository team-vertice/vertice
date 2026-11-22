// Combine the rule (when to notify) with the delivery (how to notify). In the installed app
// notification is that of the Vertex; in the browser, the system one, if allowed.
import { i18n } from "@/i18n";
import { tocarAviso } from "@/lib/audio/notices";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import {
  notificacaoNativaDisponivel,
  notificarNativo,
  pedirPermissaoNotificacaoNativa,
} from "@/lib/native/notifications";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import { useNotifications } from "@/stores/notifications";
import type { ChatMessage } from "@/types/chat";
import { deveNotificar, mencionaAlgum } from "./rules";

function tocarSom(): void {
  const { somDasNotificacoes, surdo } = useAudio.getState();
  // deafened, the sound is silent along with the voices; the card keeps appearing.
  if (surdo) return;
  void tocarAviso("notificacao", somDasNotificacoes);
}

/**
 * The app card (when installed) or system notification.
 */
function entregar(
  title: string,
  body: string,
  room: { code: string; name: string },
  tipo: "mensagem" | "mencao",
  autor: string,
): void {
  useNotifications.getState().adicionar({
    tipo,
    titulo: autor,
    texto: body,
    sala: { code: room.code, name: room.name },
    autorNome: autor,
  });
  const ponte = getDesktopBridge();
  if (ponte?.notificar) {
    tocarSom();
    ponte.notificar({ titulo: title, corpo: body, sala: room.name, codigoDaSala: room.code });
    return;
  }
  if (notificacaoNativaDisponivel()) {
    const { somDasNotificacoes, surdo } = useAudio.getState();
    void notificarNativo(
      title,
      body,
      room.code,
      somDasNotificacoes && !surdo,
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
  if (!useAudio.getState().notificacoes) return;
  const { nome: name, sala: room, participantes, perfil } = useCall.getState();
  const chat = useChat.getState();
  // Only what comes from the room I'm in, or what arrived in the chat I'm reading.
  if (!room || chat.sala !== room.code) return;
  // Mention of me, in an account, is notified by the server (`chat:mencao`), who knows
  // where I am and deliver the notice even outside this room. It wouldn't duplicate here.
  // The guest does not have his own `@`: for him the usual path is valid.
  const meuHandle = perfil?.usuario ?? null;
  if (
    perfil?.id &&
    message.texto &&
    mencionaAlgum(message.texto, [name, meuHandle])
  )
    return;
  const names = participantes.map((p) => p.nome);
  const ok = deveNotificar({
    meuNome: name,
    meusNomes: [meuHandle],
    autor: message.autor,
    texto: message.texto,
    participantes: names,
    lendoEsteChat: chat.aberto,
  });
  if (!ok) return;
  const menciona = Boolean(
    message.texto && mencionaAlgum(message.texto, [name, meuHandle]),
  );
  const title = menciona
    ? i18n.t("notifications.mentioned", { autor: message.autor })
    : message.autor;
  entregar(
    title,
    message.texto ?? i18n.t("notifications.sentFile"),
    room,
    menciona ? "mencao" : "mensagem",
    message.autor,
  );
}

/**
 * Mention warning: the server sends `chat:mencao` to whoever was tagged,
 * wherever you are — another call, no room, just the app open. Here
 * all that’s left is the delivery (sound + app card or system notification).
 */
export function notifyMention({ de, sala: room, texto: text }: MencaoRecebida): void {
  if (!useAudio.getState().notificacoes) return;
  entregar(
    i18n.t("notifications.mentioned", { autor: de }),
    text,
    room,
    "mencao",
    de,
  );
}

/**
 * Asks browser for permission once (only works within one click).
 */
export async function pedirPermissaoDeNotificacao(): Promise<void> {
  if (getDesktopBridge()?.notificar) return;
  if (notificacaoNativaDisponivel()) {
    await pedirPermissaoNotificacaoNativa();
    return;
  }
  if (typeof Notification === "undefined" || Notification.permission !== "default") return;
  await Notification.requestPermission();
}
