import "./ConfiguracaoDeAtalhos.css";
import "@/styles/acoes.css";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  atalhoDoEvento,
  formatarAtalho,
  problemaDoAtalho,
  type AcaoDeAtalho,
} from "@/lib/atalhos/atalhos";
import { obterPonte } from "@/lib/desktop/ponte";
import { ATALHOS_PADRAO, useAtalhos } from "@/stores/atalhos";

const ACOES: {
  acao: AcaoDeAtalho;
  rotuloKey: "shortcuts.mute" | "shortcuts.deafen" | "shortcuts.both";
  detalheKey:
    | "shortcuts.muteDetail"
    | "shortcuts.deafenDetail"
    | "shortcuts.bothDetail";
}[] = [
  {
    acao: "microfone",
    rotuloKey: "shortcuts.mute",
    detalheKey: "shortcuts.muteDetail",
  },
  {
    acao: "som",
    rotuloKey: "shortcuts.deafen",
    detalheKey: "shortcuts.deafenDetail",
  },
  {
    acao: "audio",
    rotuloKey: "shortcuts.both",
    detalheKey: "shortcuts.bothDetail",
  },
];

export function ConfiguracaoDeAtalhos() {
  const { t } = useTranslation();
  const atalhos = useAtalhos((estado) => estado.atalhos);
  const recusados = useAtalhos((estado) => estado.recusados);
  const { definir, definirCapturando } = useAtalhos.getState();
  const [gravando, setGravando] = useState<AcaoDeAtalho | null>(null);
  const [problema, setProblema] = useState<string | null>(null);
  const global = Boolean(obterPonte()?.definirAtalhos);
  // O processo principal devolve o motivo em texto (contrato antigo); os
  // conhecidos ganham a tradução da interface.
  const motivoTraduzido = (motivo: string) => {
    const chave =
      motivo === "combinação inválida" || motivo === "invalid"
        ? "shortcuts.invalidCombination"
        : motivo === "em uso por outro programa" || motivo === "inUse"
          ? "shortcuts.inUse"
          : null;
    return chave ? t(chave) : motivo;
  };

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
      <h3 className="config-titulo">{t("shortcuts.title")}</h3>
      <p className="modal-hint">
        {global ? t("shortcuts.globalHint") : t("shortcuts.browserHint")}
      </p>
      {ACOES.map(({ acao, rotuloKey, detalheKey }) => (
        <div className="hotkey-row" key={acao}>
          <span className="hotkey-label">
            {t(rotuloKey)} <small>{t(detalheKey)}</small>
          </span>
          <kbd className={`hotkey-keys${gravando === acao ? " is-recording" : ""}`} data-testid={`atalho-${acao}`}>
            {gravando === acao
              ? t("shortcuts.recording")
              : formatarAtalho(atalhos[acao])}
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
              {gravando === acao
                ? t("shortcuts.cancel")
                : t("shortcuts.change")}
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={!atalhos[acao]}
              data-testid={`remover-atalho-${acao}`}
              onClick={() => definir(acao, null)}
            >
              {t("shortcuts.remove")}
            </button>
          </div>
          {recusados[acao] && (
            <small className="hotkey-error" role="alert">
              {t("shortcuts.failed", {
                motivo: motivoTraduzido(recusados[acao]),
              })}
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
        {t("shortcuts.restoreDefaults")}
      </button>
    </div>
  );
}
