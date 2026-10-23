import "./SalaDeTexto.css";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icone } from "@/components/Icone";
import { fecharSalaDeTexto } from "@/lib/chat/cliente";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import { Compositor } from "./Compositor";
import { Fixados, Mensagens } from "./ListaDoChat";
import { VisualizadorDeImagem } from "./VisualizadorDeImagem";
import { useArrasteDeArquivos } from "./useArrasteDeArquivos";

/**
 * Sala só de texto: o chat ocupa o centro no lugar do palco de voz. A conversa
 * é a mesma da gaveta (mesmo store, mesmo histórico) e as permissões de sala
 * continuam valendo — `conversar` negado esconde o compositor no `Compositor`.
 */
export function SalaDeTexto() {
  const sala = useChamada((estado) => estado.salaDeTexto);
  const aba = useChat((estado) => estado.aba);
  const quantosFixados = useChat((estado) => estado.fixados.length);
  const aviso = useChat((estado) => estado.aviso);
  const { escolherAba, definirAviso } = useChat.getState();
  const { arrastando, props } = useArrasteDeArquivos();
  const area = useRef<HTMLElement>(null);
  // O visualizador abre no documento daqui (na janela destacada é outro).
  const [documento, setDocumento] = useState<Document | null>(null);
  useLayoutEffect(() => setDocumento(area.current?.ownerDocument ?? document), []);

  useEffect(() => {
    if (!aviso) return;
    const relogio = window.setTimeout(() => definirAviso(null), 4000);
    return () => clearTimeout(relogio);
  }, [aviso, definirAviso]);

  if (!sala) return null;

  return (
    <section
      ref={area}
      className="sala-texto-area"
      aria-label={`Sala de texto ${sala.name}`}
      data-testid="sala-de-texto"
      {...props}
    >
      <div className="sala-texto">
        <header className="sala-texto__topo">
          <span className="sala-texto__icone" aria-hidden="true">
            ✎
          </span>
          <div className="sala-texto__identidade">
            <strong>{sala.name}</strong>
            <small>
              sala de texto · <code>{sala.code}</code>
            </small>
          </div>
          <button
            type="button"
            className="chat-icon-button"
            title="Fechar a sala de texto"
            aria-label="Fechar a sala de texto"
            data-testid="fechar-sala-de-texto"
            onClick={() => fecharSalaDeTexto()}
          >
            <Icone nome="fechar" tamanho={18} />
          </button>
        </header>

        <div className="sala-texto__abas">
          <div className="chat-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={aba === "mensagens"}
              data-testid="aba-mensagens"
              onClick={() => escolherAba("mensagens")}
            >
              Mensagens
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={aba === "fixados"}
              data-testid="aba-fixados"
              onClick={() => escolherAba("fixados")}
            >
              Fixados{quantosFixados ? ` · ${quantosFixados}` : ""}
            </button>
          </div>
        </div>

        {aviso && (
          <p className="chat-notice" role="status">
            {aviso}
          </p>
        )}

        {aba === "mensagens" ? <Mensagens /> : <Fixados />}
        {aba === "mensagens" && <Compositor />}
        {arrastando && <div className="chat-drop">Solte para enviar</div>}
        {documento && <VisualizadorDeImagem documento={documento} />}
      </div>
    </section>
  );
}
