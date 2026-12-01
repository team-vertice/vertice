import "./ConnectionLostNotice.css";
import "@/components/Modal.css";
import "@/styles/actions.css";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { isAndroidNativeApp } from "@/lib/native/background";
import { reconnectNow } from "@/lib/runtime";
import { serverHttpAddress } from "@/lib/signaling/client";
import { forgetServer } from "@/lib/server-url";
import { useCall } from "@/stores/call";

/**
 * The server stopped answering and the automatic retries exhausted the call.
 * In the browser there is only "try again": the page itself came from the
 * server. On the desktop the app can also change the address or bring up the
 * embedded server, which is the way back when the configured one is down.
 */
export function ConnectionLostNotice() {
  const { t } = useTranslation();
  const connection = useCall((state) => state.connection);
  const incompatibility = useCall((state) => state.incompatibility);
  const bridge = getDesktopBridge();
  const androidNative = isAndroidNativeApp();

  const offline = connection === "offline" && !incompatibility;
  const [inUse, setInUse] = useState("");
  const [embedded, setEmbedded] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!offline || !bridge) return;
    let alive = true;
    void bridge
      .servidor()
      .then((data) => {
        if (!alive) return;
        setInUse(data.emUso);
        setEmbedded(data.embutido);
      })
      .catch(() => {
        /* the address in use is enough to explain the screen */
      });
    return () => {
      alive = false;
    };
  }, [offline, bridge]);

  // Each new outage starts clean; a failure from the previous one must not
  // reappear when the screen is opened again.
  useEffect(() => {
    if (!offline) return;
    setStarting(false);
    setError(null);
  }, [offline]);

  if (!offline) return null;

  const shown =
    inUse ||
    (androidNative
      ? serverHttpAddress()
      : typeof window === "undefined"
        ? ""
        : window.location.host);
  const canStartLocal = Boolean(bridge?.iniciarServidorLocal);

  const retry = () => {
    setError(null);
    reconnectNow();
  };

  const startLocal = async () => {
    if (!bridge?.iniciarServidorLocal) return;
    setStarting(true);
    setError(null);
    try {
      const response = await bridge.iniciarServidorLocal();
      if (response.error)
        setError(t("connection.localError", { motivo: response.error }));
    } catch (failure) {
      setError(
        t("connection.localError", {
          motivo: failure instanceof Error ? failure.message : String(failure),
        }),
      );
    } finally {
      setStarting(false);
    }
  };

  return (
    <div
      className="modal-backdrop connection-lost"
      data-testid="server-offline-notice"
    >
      <section
        className="modal connection-lost__panel"
        role="alertdialog"
        aria-modal="true"
        aria-label={t("connection.ariaLabel")}
      >
        <span className="eyebrow">{t("connection.eyebrow")}</span>
        <h2>{t("connection.offlineTitle")}</h2>
        <p className="modal-hint" data-testid="disconnect-reason">
          {t("connection.offlineDescription", { address: shown })}
        </p>
        <p className="connection-lost__status" data-testid="connection-status">
          {t("connection.trying")}
        </p>

        {error && (
          <p className="connection-lost__error" role="alert">
            {error}
          </p>
        )}

        <div className="auth-actions">
          <button
            type="button"
            className="primary-button"
            data-testid="reconnect-now"
            onClick={retry}
            autoFocus
          >
            {t("connection.retry")}
          </button>
          {bridge && !embedded && canStartLocal && (
            <button
              type="button"
              className="secondary-button"
              data-testid="start-local-server"
              onClick={() => void startLocal()}
              disabled={starting}
            >
              {starting
                ? t("connection.localStarting")
                : t("connection.useThisMachine")}
            </button>
          )}
        </div>

        {bridge && !embedded && (
          <p className="modal-hint connection-lost__hint">
            {t("connection.localHint")}
          </p>
        )}

        {!bridge && androidNative && (
          <div className="connection-lost__change">
            <button
              type="button"
              className="link-button"
              data-testid="switch-server"
              onClick={() => {
                forgetServer();
                window.location.reload();
              }}
            >
              {t("connection.changeServer")}
            </button>
          </div>
        )}

        {bridge ? (
          <p className="modal-hint connection-lost__hint">
            {t("connection.shellHint")}
          </p>
        ) : !androidNative ? (
          <p className="modal-hint connection-lost__hint">
            {t("connection.browserHint")}
          </p>
        ) : null}
      </section>
    </div>
  );
}
