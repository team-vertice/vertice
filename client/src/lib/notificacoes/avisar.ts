// Junta a regra (quando avisar) com a entrega (como avisar). No app instalado a
// notificação é a própria do Vértice; no navegador, a do sistema, se permitida.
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
  // Surdo, o som cala junto com as vozes; o cartão continua aparecendo.
  if (surdo) return;
  void tocarAviso("notificacao", somDasNotificacoes);
}

/** O cartão do app (quando instalado) ou a notificação do sistema. */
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
  // Muda: o som já foi o do app, e a notificação do sistema não soma outro.
  const aviso = new Notification(titulo, { body: corpo, tag: sala.code, silent: true });
  aviso.onclick = () => {
    window.focus();
    aviso.close();
  };
}

/** O que chega no `chat:mencao`: quem marcou, de qual sala e o texto. */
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
  // Só o que é da sala em que estou, ou que chegou no chat que estou lendo.
  if (!sala || chat.sala !== sala.code) return;
  // Menção a mim, numa conta, é avisada pelo servidor (`chat:mencao`), que sabe
  // onde estou e entrega o aviso mesmo fora desta sala. Aqui não duplicaria.
  // O visitante não tem `@` próprio: para ele vale o caminho de sempre.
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
 * Aviso de menção: o servidor manda `chat:mencao` para quem foi marcado,
 * esteja onde estiver — outra chamada, nenhuma sala, só com o app aberto. Aqui
 * fica só a entrega (som + cartão do app ou notificação do sistema).
 */
export function avisarMencao({ de, sala, texto }: MencaoRecebida): void {
  if (!useAudio.getState().notificacoes) return;
  entregar(i18n.t("notifications.mentioned", { autor: de }), texto, sala);
}

/** Pede a permissão do navegador uma vez (só funciona dentro de um clique). */
export async function pedirPermissaoDeNotificacao(): Promise<void> {
  if (obterPonte()?.notificar) return;
  if (typeof Notification === "undefined" || Notification.permission !== "default") return;
  await Notification.requestPermission();
}
