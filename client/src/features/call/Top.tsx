import { useTranslation } from "react-i18next";
import { MedidorDePing } from "@/features/call/PingMeter";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";

interface Props {
  aoAvisar: (mensagem: string) => void;
}

export function Topo({ aoAvisar }: Props) {
  const { t } = useTranslation();
  const room = useCall((state) => state.sala);
  const salaDeTexto = useCall((state) => state.salaDeTexto);
  const rooms = useCall((state) => state.salas);
  const lendoDeFora = useChat((state) => state.deFora);
  const codigoLido = useChat((state) => state.sala);
  // Voice room whose chat is open in the drawer, without entering it.
  const espiada =
    !salaDeTexto && lendoDeFora
      ? (rooms.find((item) => item.code === codigoLido && item.tipo !== "texto") ?? null)
      : null;
  const text = Boolean(salaDeTexto);
  // The header talks about the room on the screen — not the call, which can be
  // another (then it appears as "in the voice in …").
  const mostrada = salaDeTexto ?? espiada ?? room;
  const convite = !text && !espiada;

  const copy = async (text: string, confirmacao: string) => {
    try {
      await navigator.clipboard.writeText(text);
      aoAvisar(confirmacao);
    } catch {
      aoAvisar(t("call.top.copyFailed"));
    }
  };

  return (
    <header className="topbar">
      <div className="room-heading">
        <div className="room-symbol" aria-hidden="true">
          {text ? "✎" : (espiada?.icon ?? "⌁")}
        </div>
        <div>
          <h1 data-testid="titulo-da-sala">
            {mostrada?.name ?? t("call.top.noRoom")}
          </h1>
          <p>
            {text
              ? room
                ? t("call.top.textRoomInVoice", { sala: room.name })
                : t("call.top.textRoom")
              : espiada
                ? room
                  ? t("call.top.voiceRoomInVoice", { sala: room.name })
                  : t("call.top.voiceRoomReading")
                : room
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
              disabled={!room}
              data-testid="codigo-da-sala"
              onClick={() =>
                room && void copy(room.code, t("call.top.codeCopied"))
              }
            >
              {t("call.top.code")} <strong>{room?.code ?? "---"}</strong>
            </button>
            <button
              className="icon-button"
              title={t("call.top.copyInvite")}
              aria-label={t("call.top.copyInvite")}
              disabled={!room}
              onClick={() =>
                room &&
                void copy(
                  `${location.origin}/?sala=${room.code}`,
                  t("call.top.inviteCopied"),
                )
              }
            >
              ↗
            </button>
          </>
        )}
        <MedidorDePing />
      </div>
    </header>
  );
}
