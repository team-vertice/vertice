import { useTranslation } from "react-i18next";
import { obterPonte } from "@/lib/desktop/ponte";
import { useChamada } from "@/stores/chamada";

/**
 * Fim de linha: o endereço configurado não é um servidor Vértice compatível.
 * Tentar de novo não resolveria, então o que a tela oferece é o caminho de
 * saída — trocar o endereço, ou voltar para o servidor desta máquina.
 */
export function AvisoDeIncompatibilidade() {
  const { t } = useTranslation();
  const motivo = useChamada((estado) => estado.incompatibilidade);
  const ponte = obterPonte();
  if (!motivo) return null;

  return (
    <div className="modal-backdrop" data-testid="aviso-de-incompatibilidade">
      <section
        className="modal"
        role="alertdialog"
        aria-label={t("incompatibility.ariaLabel")}
      >
        <span className="eyebrow">{t("incompatibility.eyebrow")}</span>
        <h2>{t("incompatibility.title")}</h2>
        <p className="modal-hint" data-testid="motivo-da-incompatibilidade">
          {motivo}
        </p>
        {ponte ? (
          <div className="auth-actions">
            <button
              type="button"
              className="secondary-button"
              data-testid="voltar-para-esta-maquina"
              onClick={() => void ponte.definirServidor(null)}
            >
              {t("incompatibility.useThisMachine")}
            </button>
            <button
              type="button"
              className="primary-button"
              data-testid="recarregar-app"
              onClick={() => location.reload()}
            >
              {t("incompatibility.retry")}
            </button>
          </div>
        ) : (
          <p className="modal-hint">{t("incompatibility.browserHint")}</p>
        )}
      </section>
    </div>
  );
}
