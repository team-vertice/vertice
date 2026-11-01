import { useTranslation } from "react-i18next";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { useCall } from "@/stores/call";

/**
 * End of line: the configured address is not a compatible Vertex server.
 * Trying again wouldn't solve it, so what the screen offers is the way to
 * exit — change the address, or return to the server of this machine.
 */
export function AvisoDeIncompatibilidade() {
  const { t } = useTranslation();
  const motivo = useCall((state) => state.incompatibilidade);
  const ponte = getDesktopBridge();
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
