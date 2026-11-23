import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icon";
import { MedidorDePing } from "@/features/call/PingMeter";
import { VpnRoomButton } from "@/features/vpn/VpnRoomButton";
import { SinoDeNotificacoes } from "@/features/notifications/NotificationBell";
import { closeChat } from "@/lib/chat/client";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import type { AppNotification } from "@/stores/notifications";

interface Props {
  aoAvisar: (mensagem: string) => void;
  /** Mobile drawer with rooms and participants. */
  menuAberto?: boolean;
  aoAlternarMenu?: () => void;
  /** Mobile action on the right: people outside the call, chat inside it. */
  pessoasAbertas?: boolean;
  aoAlternarPessoas?: () => void;
  pessoasOnline?: number;
  aoAbrirNotificacao?: (item: AppNotification) => void;
  /** Welcome screen: the people action wins even while a call stays active. */
  inicio?: boolean;
}

export function Topo({
  aoAvisar,
  menuAberto = false,
  aoAlternarMenu,
  pessoasAbertas = false,
  aoAlternarPessoas,
  pessoasOnline = 0,
  aoAbrirNotificacao,
  inicio = false,
}: Props) {
  const { t } = useTranslation();
  const room = useCall((state) => state.sala);
  const salaDeTexto = useCall((state) => state.salaDeTexto);
  const rooms = useCall((state) => state.salas);
  const lendoDeFora = useChat((state) => state.deFora);
  const codigoLido = useChat((state) => state.sala);
  const chatAberto = useChat((state) => state.aberto);
  const chatDestacado = useChat((state) => state.destacado);
  const naoLidas = useChat((state) => state.naoLidas);
  // Same rule as the floating ball: people outside the call (or in the text
  // room), chat while inside a voice room.
  const mostrarPessoas = inicio || !room || salaDeTexto !== null;
  // Voice room whose chat is open in the drawer, without entering it.
  const espiada =
    !salaDeTexto && lendoDeFora
      ? (rooms.find(
          (item) => item.code === codigoLido && item.tipo !== "texto",
        ) ?? null)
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

  const alternarConversa = () => {
    const chat = useChat.getState();
    if (chatDestacado) chat.recolher();
    else if (chatAberto) closeChat();
    else chat.alternar();
  };

  return (
    <header className="topbar">
      <div className="room-heading">
        <button
          type="button"
          className={`mobile-brand${menuAberto ? " is-open" : ""}`}
          aria-label={t(menuAberto ? "app.closeMenu" : "app.openMenu")}
          aria-expanded={menuAberto}
          aria-controls="menu-lateral"
          title={t(menuAberto ? "app.closeMenu" : "app.openMenu")}
          data-testid="abrir-menu"
          onClick={aoAlternarMenu}
        >
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        </button>
        <div className="room-symbol" aria-hidden="true">
          {text ? "✎" : (espiada?.icon ?? "⌁")}
        </div>
        <div className="room-heading-copy">
          <div className="room-heading-top">
            <h1 data-testid="titulo-da-sala">
              {mostrada?.name ?? t("call.top.noRoom")}
            </h1>
            {!text && !espiada && <VpnRoomButton />}
          </div>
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
        <div className="topbar-actions-desktop">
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

        {mostrarPessoas ? (
          <button
            type="button"
            className="mobile-action"
            aria-label={t("chat.people.serverTitle")}
            aria-pressed={pessoasAbertas}
            title={t("chat.people.serverTitle")}
            data-testid="acao-mobile-pessoas"
            onClick={aoAlternarPessoas}
          >
            <Icone nome="pessoas" tamanho={22} />
            {pessoasOnline > 0 && (
              <span className="chat-badge">
                {pessoasOnline > 99 ? "99+" : pessoasOnline}
              </span>
            )}
          </button>
        ) : (
          <button
            type="button"
            className="mobile-action"
            aria-label={chatAberto ? t("chat.fab.close") : t("chat.fab.open")}
            aria-pressed={chatAberto}
            title={t("chat.fab.hint")}
            data-testid="acao-mobile-chat"
            onClick={alternarConversa}
          >
            <Icone nome="chat" tamanho={22} />
            {naoLidas > 0 && (
              <span className="chat-badge">
                {naoLidas > 99 ? "99+" : naoLidas}
              </span>
            )}
          </button>
        )}

        <SinoDeNotificacoes aoAbrir={aoAbrirNotificacao} />
      </div>
    </header>
  );
}
