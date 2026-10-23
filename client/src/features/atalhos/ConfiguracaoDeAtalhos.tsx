import "./ConfiguracaoDeAtalhos.css";
import "@/styles/acoes.css";
import { useEffect, useState } from "react";
import {
  atalhoDoEvento,
  formatarAtalho,
  problemaDoAtalho,
  type AcaoDeAtalho,
} from "@/lib/atalhos/atalhos";
import { obterPonte } from "@/lib/desktop/ponte";
import { ATALHOS_PADRAO, useAtalhos } from "@/stores/atalhos";

const ACOES: { acao: AcaoDeAtalho; rotulo: string; detalhe: string }[] = [
  { acao: "microfone", rotulo: "Mudo", detalhe: "liga e desliga o microfone" },
  { acao: "som", rotulo: "Surdo", detalhe: "para de ouvir; o microfone fica como está" },
  { acao: "audio", rotulo: "Ambos", detalhe: "surdo e mudo de uma vez" },
];

export function ConfiguracaoDeAtalhos() {
  const atalhos = useAtalhos((estado) => estado.atalhos);
  const recusados = useAtalhos((estado) => estado.recusados);
  const { definir, definirCapturando } = useAtalhos.getState();
  const [gravando, setGravando] = useState<AcaoDeAtalho | null>(null);
  const [problema, setProblema] = useState<string | null>(null);
  const global = Boolean(obterPonte()?.definirAtalhos);

  // Gravando: a próxima combinação completa vira o atalho. Esc desiste.
  useEffect(() => {
    if (!gravando) return;
    definirCapturando(true);
    const aoTeclar = (evento: KeyboardEvent) => {
      evento.preventDefault();
      evento.stopPropagation();
      if (evento.code === "Escape") {
        setGravando(null);
        setProblema(null);
        return;
      }
      const atalho = atalhoDoEvento(evento);
      if (!atalho) return; // só modificadores até agora
      const motivo = problemaDoAtalho(atalho);
      if (motivo) return setProblema(motivo);
      definir(gravando, atalho);
      setProblema(null);
      setGravando(null);
    };
    // Na captura: chega antes de qualquer outro ouvinte (inclusive o Esc do modal).
    document.addEventListener("keydown", aoTeclar, true);
    return () => {
      document.removeEventListener("keydown", aoTeclar, true);
      definirCapturando(false);
    };
  }, [gravando, definir, definirCapturando]);

  return (
    <div className="hotkeys" data-testid="configuracao-de-atalhos">
      <h3 className="config-titulo">Atalhos</h3>
      <p className="modal-hint">
        {global
          ? "Valem mesmo com o Vértice em segundo plano — num jogo, por exemplo."
          : "No navegador, valem com esta página em foco."}
      </p>
      {ACOES.map(({ acao, rotulo, detalhe }) => (
        <div className="hotkey-row" key={acao}>
          <span className="hotkey-label">
            {rotulo} <small>{detalhe}</small>
          </span>
          <kbd className={`hotkey-keys${gravando === acao ? " is-recording" : ""}`} data-testid={`atalho-${acao}`}>
            {gravando === acao ? "aperte as teclas…" : formatarAtalho(atalhos[acao])}
          </kbd>
          <div className="hotkey-actions">
            <button
              type="button"
              className="secondary-button"
              data-testid={`alterar-atalho-${acao}`}
              onClick={() => {
                setProblema(null);
                setGravando(gravando === acao ? null : acao);
              }}
            >
              {gravando === acao ? "Cancelar" : "Alterar"}
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={!atalhos[acao]}
              data-testid={`remover-atalho-${acao}`}
              onClick={() => definir(acao, null)}
            >
              Remover
            </button>
          </div>
          {recusados[acao] && (
            <small className="hotkey-error" role="alert">
              Não funcionou: {recusados[acao]}.
            </small>
          )}
        </div>
      ))}
      {problema && (
        <p className="hotkey-error" role="alert" data-testid="problema-do-atalho">
          {problema}
        </p>
      )}
      <button
        type="button"
        className="link-button"
        onClick={() => {
          for (const { acao } of ACOES) definir(acao, ATALHOS_PADRAO[acao]);
        }}
      >
        Restaurar os atalhos padrão
      </button>
    </div>
  );
}
