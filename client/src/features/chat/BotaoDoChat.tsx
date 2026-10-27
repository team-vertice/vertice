import "./BotaoDoChat.css";
import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icone";
import { fecharChat } from "@/lib/chat/cliente";
import { useChat } from "@/stores/chat";
import { abrirJanelaEm } from "./JanelaDoChat";
import { useArrasteDoBotao } from "./useArrasteDoBotao";

/**
 * Botão flutuante que abre e fecha a gaveta, com o contador de não lidas. Dá
 * para arrastá-lo: ele gruda na borda mais próxima de onde for solto — qualquer
 * das quatro —, e a gaveta abre dali. Puxado para fora da janela, o chat se
 * destaca numa janela própria, aberta onde o botão foi solto.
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

  // Parado, a posição é proporção da janela: sobrevive a redimensionar. O
  // botão nunca encosta nos cantos (52 px do botão + 16 px de folga de cada lado).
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
        // Fechar uma gaveta de leitura de fora devolve o chat da própria sala.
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
