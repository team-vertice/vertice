// Combine the rule (when to notify) with the delivery (how to notify). In the installed app
// notification is that of the Vertex; in the browser, the system one, if allowed.
import { i18n } from "@/i18n";
import { tocarAviso } from "@/lib/audio/avisos";
import { obterPonte } from "@/lib/desktop/ponte";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import type { MensagemDoChat } from "@/types/chat";
import { deveNotificar, mencionaAlgum } from "./regras";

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
  titulo: string,
  corpo: string,
  sala: { code: string; name: string },
): void {
  tocarSom();
  const ponte = obterPonte();
  if (ponte?.notificar) {
    ponte.notificar({ titulo, corpo, sala: sala.name, codigoDaSala: sala.code });
    return;
  }
  if (typeof Notification === "undefined" || Notification.permission !== "granted")
    return;
  // Change: the sound was already that of the app, and the system notification does not add anything else.
  const aviso = new Notification(titulo, { body: corpo, tag: sala.code, silent: true });
  aviso.onclick = () => {
    window.focus();
    aviso.close();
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

export function avisarSeNecessario(mensagem: MensagemDoChat): void {
  if (!useAudio.getState().notificacoes) return;
  const { nome, sala, participantes, perfil } = useChamada.getState();
  const chat = useChat.getState();
  // Only what comes from the room I'm in, or what arrived in the chat I'm reading.
  if (!sala || chat.sala !== sala.code) return;
  // Mention of me, in an account, is notified by the server (`chat:mencao`), who knows
  // where I am and deliver the notice even outside this room. It wouldn't duplicate here.
  // The guest does not have his own `@`: for him the usual path is valid.
  const meuHandle = perfil?.usuario ?? null;
  if (
    perfil?.id &&
    mensagem.texto &&
    mencionaAlgum(mensagem.texto, [nome, meuHandle])
  )
    return;
  const nomes = participantes.map((p) => p.nome);
  const ok = deveNotificar({
    meuNome: nome,
    meusNomes: [meuHandle],
    autor: mensagem.autor,
    texto: mensagem.texto,
    participantes: nomes,
    lendoEsteChat: chat.aberto,
  });
  if (!ok) return;
  const menciona = Boolean(
    mensagem.texto && mencionaAlgum(mensagem.texto, [nome, meuHandle]),
  );
  const titulo = menciona
    ? i18n.t("notifications.mentioned", { autor: mensagem.autor })
    : mensagem.autor;
  entregar(titulo, mensagem.texto ?? i18n.t("notifications.sentFile"), sala);
}

/**
 * Mention warning: the server sends `chat:mencao` to whoever was tagged,
 * wherever you are — another call, no room, just the app open. Here
 * all that’s left is the delivery (sound + app card or system notification).
 */
export function avisarMencao({ de, sala, texto }: MencaoRecebida): void {
  if (!useAudio.getState().notificacoes) return;
  entregar(i18n.t("notifications.mentioned", { autor: de }), texto, sala);
}

/**
 * Asks browser for permission once (only works within one click).
 */
export async function pedirPermissaoDeNotificacao(): Promise<void> {
  if (obterPonte()?.notificar) return;
  if (typeof Notification === "undefined" || Notification.permission !== "default") return;
  await Notification.requestPermission();
}
