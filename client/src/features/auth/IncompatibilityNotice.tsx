import { useState } from "react";
import { useTranslation } from "react-i18next";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { useUpdateStatus } from "@/features/updates/useUpdateStatus";
import { useCall } from "@/stores/call";

/**
 * End of line: the configured address is not a compatible Vertex server.
 * Trying again wouldn't solve it; the screen offers the update path and the
 * way out (change the address or return to this machine's server).
 */
export function IncompatibilityNotice() {
  const { t } = useTranslation();
  const reason = useCall((state) => state.incompatibility);
  const bridge = getDesktopBridge();
  const updateApi = bridge?.atualizacao;
  const updateStatus = useUpdateStatus();
  const [busy, setBusy] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  if (!reason) return null;

  const updateReady = updateStatus?.estado === "pronta";
  const updateBusy =
    busy ||
    updateStatus?.estado === "verificando" ||
    updateStatus?.estado === "baixando";
  const updateVersion = updateStatus?.versao ?? "";

  const runUpdate = async () => {
    setUpdateError(null);
    if (!updateApi) {
      // In the browser the client is served by the server; a reload is the only
      // path to pick up a new build.
      location.reload();
      return;
    }
    if (updateReady) {
      const result = await updateApi.instalar();
      if (result?.error) setUpdateError(result.error);
      return;
    }
    setBusy(true);
    try {
      const result = await updateApi.verificar();
      if (result?.estado === "erro")
        setUpdateError(result.erro ?? t("updates.error"));
      else if (result?.estado === "indisponivel")
        setUpdateError(
          result.motivo === "sem-feed"
            ? t("updates.noFeed")
            : t("updates.unavailable"),
        );
    } catch (error) {
      setUpdateError(
        t("incompatibility.updateError", {
          motivo: String((error as Error)?.message ?? error),
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const updateLabel = updateReady
    ? t("incompatibility.updateRestart")
    : updateBusy
      ? t("incompatibility.updating")
      : t("incompatibility.update");

  return (
    <div className="modal-backdrop" data-testid="incompatibility-notice">
      <section
        className="modal"
        role="alertdialog"
        aria-label={t("incompatibility.ariaLabel")}
      >
        <span className="eyebrow">{t("incompatibility.eyebrow")}</span>
        <h2>{t("incompatibility.title")}</h2>
        <p className="modal-hint" data-testid="incompatibility-reason">
          {reason}
        </p>
        {updateReady && (
          <p className="modal-hint" data-testid="incompatibility-update-ready">
            {t("incompatibility.updateReady", { versao: updateVersion })}
          </p>
        )}
        {updateError && (
          <p className="theme-error" role="alert" data-testid="incompatibility-update-error">
            {updateError}
          </p>
        )}
        <div className="auth-actions">
          <button
            type="button"
            className="primary-button"
            data-testid="update-app"
            disabled={updateBusy}
            onClick={() => void runUpdate()}
          >
            {updateLabel}
          </button>
          {bridge && (
            <>
              <button
                type="button"
                className="secondary-button"
                data-testid="back-to-this-machine"
                onClick={() => void bridge.definirServidor(null)}
              >
                {t("incompatibility.useThisMachine")}
              </button>
              <button
                type="button"
                className="secondary-button"
                data-testid="reload-app"
                onClick={() => location.reload()}
              >
                {t("incompatibility.retry")}
              </button>
            </>
          )}
        </div>
        {!bridge && (
          <p className="modal-hint">{t("incompatibility.browserHint")}</p>
        )}
      </section>
    </div>
  );
}
