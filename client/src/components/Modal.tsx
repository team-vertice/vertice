import "./Modal.css";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

interface Props {
  titulo: string;
  aberto: boolean;
  aoFechar: () => void;
  children: ReactNode;
  rodape?: ReactNode;
  testId?: string;
  className?: string;
  /** Rótulo curto acima do título (o código da sala, por exemplo). */
  eyebrow?: string;
  /** Uma linha de contexto logo abaixo do título. */
  descricao?: string;
}

/** Diálogo com foco preso e Esc para fechar — o mesmo comportamento das
 *  janelas nativas que o usuário espera. */
export function Modal({
  titulo,
  aberto,
  aoFechar,
  children,
  rodape,
  testId,
  className = "",
  eyebrow,
  descricao,
}: Props) {
  const { t } = useTranslation();
  const caixa = useRef<HTMLDivElement>(null);
  const idDaDescricao = useId();

  useEffect(() => {
    if (!aberto) return;
    const anterior = document.activeElement as HTMLElement | null;
    caixa.current?.focus();
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") aoFechar();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      anterior?.focus?.();
    };
  }, [aberto, aoFechar]);

  if (!aberto) return null;

  return (
    <div
      className="modal-fundo"
      onPointerDown={(e) => e.target === e.currentTarget && aoFechar()}
    >
      <div
        className={`modal modal--shell ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        aria-describedby={descricao ? idDaDescricao : undefined}
        tabIndex={-1}
        ref={caixa}
        data-testid={testId}
      >
        <header className="modal__cabecalho">
          <div className="modal__titulos">
            {eyebrow && <span className="modal__eyebrow">{eyebrow}</span>}
            <h2>{titulo}</h2>
            {descricao && (
              <p className="modal__descricao" id={idDaDescricao}>
                {descricao}
              </p>
            )}
          </div>
          <button
            type="button"
            className="modal__fechar"
            onClick={aoFechar}
            aria-label={t("common.close")}
          >
            ✕
          </button>
        </header>
        <div className="modal__corpo">{children}</div>
        {rodape && <footer className="modal__rodape">{rodape}</footer>}
      </div>
    </div>
  );
}

