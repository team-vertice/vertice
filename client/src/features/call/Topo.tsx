import { useTranslation } from "react-i18next";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";

interface Props {
  aoAvisar: (mensagem: string) => void;
}

export function Topo({ aoAvisar }: Props) {
  const { t } = useTranslation();
  const sala = useChamada((estado) => estado.sala);
  const salaDeTexto = useChamada((estado) => estado.salaDeTexto);
  const salas = useChamada((estado) => estado.salas);
  const lendoDeFora = useChat((estado) => estado.deFora);
  const codigoLido = useChat((estado) => estado.sala);
  // Voice room whose chat is open in the drawer, without entering it.
  const espiada =
    !salaDeTexto && lendoDeFora
      ? (salas.find((item) => item.code === codigoLido && item.tipo !== "texto") ?? null)
      : null;
  const texto = Boolean(salaDeTexto);
  // The header talks about the room on the screen — not the call, which can be
  // another (then it appears as "in the voice in …").
  const mostrada = salaDeTexto ?? espiada ?? sala;
  const convite = !texto && !espiada;

  const copiar = async (texto: string, confirmacao: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      aoAvisar(confirmacao);
    } catch {
      aoAvisar(t("call.top.copyFailed"));
    }
  };

  return (
    <header className="topbar">
      <div className="room-heading">
        <div className="room-symbol" aria-hidden="true">
          {texto ? "✎" : (espiada?.icon ?? "⌁")}
        </div>
        <div>
          <h1 data-testid="titulo-da-sala">
            {mostrada?.name ?? t("call.top.noRoom")}
          </h1>
          <p>
            {texto
              ? sala
                ? t("call.top.textRoomInVoice", { sala: sala.name })
                : t("call.top.textRoom")
              : espiada
                ? sala
                  ? t("call.top.voiceRoomInVoice", { sala: sala.name })
                  : t("call.top.voiceRoomReading")
                : sala
                  ? t("call.top.voiceRoomActive")
                  : t("call.top.chooseRoom")}
          </p>
        </div>
      </div>
      <div className="topbar-actions">
        {convite && (
          <span className="secure-label">
            <i className="secure-dot" /> {t("call.top.webrtc")}
          </span>
        )}
        {convite && (
          <>
            <button
              className="code-button"
              title={t("call.top.copyCode")}
              disabled={!sala}
              data-testid="codigo-da-sala"
              onClick={() =>
                sala && void copiar(sala.code, t("call.top.codeCopied"))
              }
            >
              {t("call.top.code")} <strong>{sala?.code ?? "---"}</strong>
            </button>
            <button
              className="icon-button"
              title={t("call.top.copyInvite")}
              aria-label={t("call.top.copyInvite")}
              disabled={!sala}
              onClick={() =>
                sala &&
                void copiar(
                  `${location.origin}/?sala=${sala.code}`,
                  t("call.top.inviteCopied"),
                )
              }
            >
              ↗
            </button>
          </>
        )}
      </div>
    </header>
  );
}
