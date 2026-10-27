import "./BarraDeTitulo.css";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icone } from "@/components/Icone";
import { obterPonte } from "@/lib/desktop/ponte";
import { useChamada } from "@/stores/chamada";

/** Os glifos de janela, desenhados no traço dos outros ícones do app. */
function GlifoDeJanela({ tipo }: { tipo: "minimizar" | "maximizar" | "restaurar" }) {
  return (
    <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      {tipo === "minimizar" && <path d="M2 6.5h8" stroke="currentColor" strokeWidth="1.3" />}
      {tipo === "maximizar" && (
        <rect x="2" y="2" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
      )}
      {tipo === "restaurar" && (
        <>
          <rect x="2" y="4" width="6" height="6" rx="1.2" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M4.5 2.6h4a1.4 1.4 0 0 1 1.4 1.4v4" fill="none" stroke="currentColor" strokeWidth="1.3" />
        </>
      )}
    </svg>
  );
}

/**
 * A barra de cima da janela do desktop, no lugar da moldura do sistema: o
 * nome do app e o da sala, e os botões da janela. Arrastar move a janela
 * (-webkit-app-region no CSS); clique duplo maximiza. No navegador e no macOS
 * (moldura nativa) não há ponte de janela, e ela não aparece.
 */
export function BarraDeTitulo() {
  const { t } = useTranslation();
  const janela = obterPonte()?.janela ?? null;
  const sala = useChamada((estado) => estado.sala);
  const [maximizada, setMaximizada] = useState(false);

  useEffect(() => {
    if (!janela) return;
    // O resto do app desce o tamanho da barra (--topo-da-janela no CSS).
    document.body.classList.add("com-barra-de-titulo");
    void janela.maximizada().then(setMaximizada);
    const parar = janela.aoMudarMaximizada(setMaximizada);
    return () => {
      parar();
      document.body.classList.remove("com-barra-de-titulo");
    };
  }, [janela]);

  if (!janela) return null;
  return (
    <header className="titlebar" data-testid="barra-de-titulo">
      <div
        className="titlebar-drag"
        data-testid="barra-de-titulo-arraste"
        onDoubleClick={() => janela.alternarMaximizar()}
      >
        <span className="brand-mark titlebar-mark" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <span className="titlebar-app">Vértice</span>
        {sala && (
          <>
            <span className="titlebar-sep" aria-hidden="true">
              /
            </span>
            <span className="titlebar-room" data-testid="titulo-da-janela-sala">
              {sala.name}
            </span>
          </>
        )}
      </div>
      <div className="titlebar-controls">
        <button
          type="button"
          className="titlebar-button"
          aria-label={t("window.minimize")}
          title={t("window.minimize")}
          onClick={() => janela.minimizar()}
        >
          <GlifoDeJanela tipo="minimizar" />
        </button>
        <button
          type="button"
          className="titlebar-button"
          aria-label={
            maximizada ? t("window.restore") : t("window.maximize")
          }
          title={maximizada ? t("window.restore") : t("window.maximize")}
          onClick={() => janela.alternarMaximizar()}
        >
          <GlifoDeJanela tipo={maximizada ? "restaurar" : "maximizar"} />
        </button>
        <button
          type="button"
          className="titlebar-button is-close"
          aria-label={t("window.close")}
          title={t("window.closeTitle")}
          onClick={() => janela.fechar()}
        >
          <Icone nome="fechar" tamanho={14} />
        </button>
      </div>
    </header>
  );
}
