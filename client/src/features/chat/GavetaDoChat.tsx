import "./GavetaDoChat.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Icone } from "@/components/Icone";
import { fecharChat } from "@/lib/chat/cliente";
import { entrarNaSala } from "@/lib/runtime";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import { Compositor } from "./Compositor";
import { ListaDePessoas } from "./ListaDePessoas";
import { Fixados, Mensagens } from "./ListaDoChat";
import { VisualizadorDeImagem } from "./VisualizadorDeImagem";
import { useArrasteDeArquivos } from "./useArrasteDeArquivos";

/**
 * The chat drawer. `destacada` is the same drawer drawn in its own window
 * (see JanelaDoChat): occupies the entire window and replaces "highlight" with "back".
 */
export function GavetaDoChat({ destacada = false }: { destacada?: boolean }) {
  const { t } = useTranslation();
  const aberto = useChat((estado) => estado.aberto) || destacada;
  const aba = useChat((estado) => estado.aba);
  const quantosFixados = useChat((estado) => estado.fixados.length);
  const aviso = useChat((estado) => estado.aviso);
  const lado = useChat((estado) => estado.lado);
  const deFora = useChat((estado) => estado.deFora);
  const codigoLido = useChat((estado) => estado.sala);
  const nomeDaSalaLida = useChamada(
    (estado) =>
      estado.salas.find((s) => s.code === codigoLido)?.name ?? codigoLido,
  );
  const { escolherAba, definirAviso, destacar, recolher } = useChat.getState();
  // Those who only read from the outside also stop reading when closing.
  const fechar = fecharChat;
  const { arrastando, props: gestos } = useArrasteDeArquivos();
  const gaveta = useRef<HTMLElement>(null);
  // The viewer opens in the drawer document: in the highlighted window, it is hers.
  const [documento, setDocumento] = useState<Document | null>(null);
  useLayoutEffect(
    () => setDocumento(gaveta.current?.ownerDocument ?? document),
    [],
  );

  // Esc closes the drawer in the app. Not in the highlighted window: the X is the one who closes it there
  // from the window itself, and the document is another.
  useEffect(() => {
    if (!aberto || destacada) return;
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") fecharChat();
    };
    const documento = gaveta.current?.ownerDocument ?? document;
    documento.addEventListener("keydown", aoTeclar);
    return () => documento.removeEventListener("keydown", aoTeclar);
  }, [aberto, destacada]);

  useEffect(() => {
    if (!aviso) return;
    const relogio = window.setTimeout(() => definirAviso(null), 4000);
    return () => clearTimeout(relogio);
  }, [aviso, definirAviso]);

  return (
    <aside
      ref={gaveta}
      className={`chat-drawer ${destacada ? "is-detached" : `lado-${lado}`}${aberto ? " is-open" : ""}${arrastando ? " is-dropping" : ""}`}
      aria-label={t("chat.drawer.aria")}
      aria-hidden={!aberto}
      data-testid="gaveta-do-chat"
      {...gestos}
    >
      <header className="chat-header">
        <div className="chat-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={aba === "mensagens"}
            data-testid="aba-mensagens"
            onClick={() => escolherAba("mensagens")}
          >
            {t("chat.drawer.messages")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === "fixados"}
            data-testid="aba-fixados"
            onClick={() => escolherAba("fixados")}
          >
            {t("chat.drawer.pinned")}
            {quantosFixados ? ` · ${quantosFixados}` : ""}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === "pessoas"}
            data-testid="aba-pessoas"
            onClick={() => escolherAba("pessoas")}
          >
            {t("chat.drawer.users")}
          </button>
        </div>
        <div className="chat-header-actions">
          {destacada ? (
            <button
              type="button"
              className="chat-icon-button"
              title={t("chat.drawer.back")}
              aria-label={t("chat.drawer.back")}
              data-testid="recolher-chat"
              onClick={recolher}
            >
              <Icone nome="reduzir" tamanho={18} />
            </button>
          ) : (
            <>
              <button
                type="button"
                className="chat-icon-button"
                title={t("chat.drawer.detach")}
                aria-label={t("chat.drawer.detach")}
                data-testid="destacar-chat"
                onClick={destacar}
              >
                <Icone nome="expandir" tamanho={18} />
              </button>
              <button
                type="button"
                className="chat-icon-button"
                aria-label={t("chat.drawer.close")}
                onClick={fechar}
              >
                <Icone nome="fechar" tamanho={18} />
              </button>
            </>
          )}
        </div>
      </header>
      {aviso && (
        <p className="chat-notice" role="status">
          {aviso}
        </p>
      )}
      {aba === "mensagens" && <Mensagens />}
      {aba === "fixados" && <Fixados />}
      {aba === "pessoas" && codigoLido && <ListaDePessoas code={codigoLido} />}
      {aba === "mensagens" && deFora && (
        // Those who read from outside also write; it's just not on the voice call.
        <div className="chat-outside" data-testid="chat-fora-da-chamada">
          <span>
            <Trans
              i18nKey="chat.drawer.outside"
              values={{ sala: nomeDaSalaLida }}
              components={{ b: <b /> }}
            />
          </span>
          <button
            type="button"
            className="chat-join"
            onClick={() => codigoLido && entrarNaSala(codigoLido)}
          >
            {t("chat.drawer.join")}
          </button>
        </div>
      )}
      {aba === "mensagens" && <Compositor />}
      {arrastando && (
        <div className="chat-drop">{t("chat.drawer.drop")}</div>
      )}
      {documento && <VisualizadorDeImagem documento={documento} />}
    </aside>
  );
}
