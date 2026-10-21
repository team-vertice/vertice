// Junta a regra (quando avisar) com a entrega (como avisar). No app instalado a
// notificação é a própria do Vértice; no navegador, a do sistema, se permitida.
import { tocarAviso } from "@/lib/audio/avisos";
import { obterPonte } from "@/lib/desktop/ponte";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import type { MensagemDoChat } from "@/types/chat";
import { deveNotificar, mencionaVoce } from "./regras";

function tocarSom(): void {
  const { somDasNotificacoes, surdo } = useAudio.getState();
  // Surdo, o som cala junto com as vozes; o cartão continua aparecendo.
  if (surdo) return;
  void tocarAviso("notificacao", somDasNotificacoes);
}

export function avisarSeNecessario(mensagem: MensagemDoChat): void {
  if (!useAudio.getState().notificacoes) return;
  const { nome, sala, participantes } = useChamada.getState();
  const chat = useChat.getState();
  // Só o que é da sala em que estou, ou que chegou no chat que estou lendo.
  if (!sala || chat.sala !== sala.code) return;
  const nomes = participantes.map((p) => p.nome);
  const menciona = Boolean(mensagem.texto && mencionaVoce(mensagem.texto, nome));
  const ok = deveNotificar({
    meuNome: nome,
    autor: mensagem.autor,
    texto: mensagem.texto,
    participantes: nomes,
    lendoEsteChat: chat.aberto,
  });
  if (!ok) return;
  const titulo = menciona ? `${mensagem.autor} mencionou você` : mensagem.autor;
  const corpo = mensagem.texto ?? "enviou um arquivo";
  tocarSom();
  const ponte = obterPonte();
  if (ponte?.notificar) {
    ponte.notificar({ titulo, corpo, sala: sala.name, codigoDaSala: sala.code });
    return;
  }
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  // Muda: o som já foi o do app, e a notificação do sistema não soma outro.
  const aviso = new Notification(titulo, { body: corpo, tag: sala.code, silent: true });
  aviso.onclick = () => {
    window.focus();
    aviso.close();
  };
}

/** Pede a permissão do navegador uma vez (só funciona dentro de um clique). */
export async function pedirPermissaoDeNotificacao(): Promise<void> {
  if (obterPonte()?.notificar) return;
  if (typeof Notification === "undefined" || Notification.permission !== "default") return;
  await Notification.requestPermission();
}
