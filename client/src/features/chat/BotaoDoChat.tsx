import "./BotaoDoChat.css";
import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icone";
import { fecharChat } from "@/lib/chat/cliente";
import { useChat } from "@/stores/chat";
import { abrirJanelaEm } from "./JanelaDoChat";
import { useArrasteDoBotao } from "./useArrasteDoBotao";

/**
 * Floating button that opens and closes the drawer, with the unread counter. Give
 * to drag it: it sticks to the edge closest to where it is dropped — whatever
 * four o'clock — and the drawer opens from there. Pulled out of the window, the chat becomes
 * highlights in its own window, opened where the button was released.
 */
export function BotaoDoChat() {
  const { t } = useTranslation();
  const aberto = useChat((estado) => estado.aberto);
  const naoLidas = useChat((estado) => estado.naoLidas);
  const lado = useChat((estado) => estado.lado);
  const posicao = useChat((estado) => estado.posicao);
  const { alternar, posicionar, destacar } = useChat.getState();
  const arraste = useArrasteDoBotao((soltura) => {
    if (!soltura.fora) return posicionar(soltura.lado, soltura.posicao);
    abrirJanelaEm({ x: soltura.telaX, y: soltura.telaY });
    destacar();
  });

  // When stopped, the role is the proportion of the window: it survives resizing. THE
  // button never touches the corners (52 px of the button + 16 px of clearance on each side).
  const nasLaterais = lado === "esquerda" || lado === "direita";
  const estilo =
    arraste.posicao ??
    (nasLaterais
      ? { top: `calc(${posicao} * (100dvh - 84px - var(--topo-da-janela)) + 16px + var(--topo-da-janela))` }
      : { left: `calc(${posicao} * (100vw - 84px) + 16px)` });

  return (
    <button
      type="button"
      className={`chat-fab lado-${lado}${aberto ? " is-open" : ""}${arraste.arrastando ? " is-dragging" : ""}`}
      style={estilo}
      aria-label={aberto ? t("chat.fab.close") : t("chat.fab.open")}
      aria-pressed={aberto}
      title={t("chat.fab.hint")}
      data-testid="botao-chat"
      {...arraste.manipuladores}
      onClick={() => {
        if (arraste.foiArrasto()) return;
        // Closing a reading drawer from outside returns the chat to the room itself.
        if (aberto) fecharChat();
        else alternar();
      }}
    >
      <Icone nome="chat" tamanho={22} />
      {naoLidas > 0 && (
        <span className="chat-badge" data-testid="nao-lidas">
          {naoLidas > 99 ? "99+" : naoLidas}
        </span>
      )}
    </button>
  );
}
