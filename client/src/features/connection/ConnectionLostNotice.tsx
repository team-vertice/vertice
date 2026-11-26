import "./ConnectionLostNotice.css";
import "@/components/Modal.css";
import "@/styles/actions.css";
import { useEffect, useState, type FormEvent } from "react";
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

  const offline = connection === "sem-conexao" && !incompatibility;
  const [address, setAddress] = useState("");
  const [inUse, setInUse] = useState("");
  const [embedded, setEmbedded] = useState(false);
  const [changingServer, setChangingServer] = useState(false);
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
        setAddress(data.configurado ?? "");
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
    setChangingServer(false);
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

  const saveServer = async (event: FormEvent) => {
    event.preventDefault();
    if (!bridge) return;
    const destination = address.trim();
    if (!destination) return;
    const response = await bridge.definirServidor(destination);
    if (response.error)
      setError(t("connection.serverError", { motivo: response.error }));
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
      data-testid="aviso-de-servidor-fora"
    >
      <section
        className="modal connection-lost__panel"
        role="alertdialog"
        aria-modal="true"
        aria-label={t("connection.ariaLabel")}
      >
        <span className="eyebrow">{t("connection.eyebrow")}</span>
        <h2>{t("connection.offlineTitle")}</h2>
        <p className="modal-hint" data-testid="motivo-da-queda">
          {t("connection.offlineDescription", { address: shown })}
        </p>
        <p className="connection-lost__status" data-testid="situacao-da-conexao">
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
            data-testid="reconectar-agora"
            onClick={retry}
            autoFocus
          >
            {t("connection.retry")}
          </button>
          {bridge && !embedded && canStartLocal && (
            <button
              type="button"
              className="secondary-button"
              data-testid="iniciar-servidor-local"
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
              data-testid="trocar-servidor"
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
          <div className="connection-lost__change">
            <button
              type="button"
              className="link-button"
              data-testid="abrir-troca-de-servidor"
              aria-expanded={changingServer}
              onClick={() => setChangingServer((open) => !open)}
            >
              {t("connection.changeServer")}
            </button>
            {changingServer && (
              <form onSubmit={(event) => void saveServer(event)}>
                <label htmlFor="connectionServer">
                  {t("connection.serverAddress")}
                </label>
                <input
                  id="connectionServer"
                  type="url"
                  autoComplete="off"
                  placeholder={t("connection.serverPlaceholder")}
                  value={address}
                  data-testid="endereco-do-servidor"
                  onChange={(event) => setAddress(event.target.value)}
                />
                <button
                  type="submit"
                  className="primary-button"
                  data-testid="salvar-servidor"
                  disabled={!address.trim()}
                >
                  {t("connection.saveServer")}
                </button>
              </form>
            )}
          </div>
        ) : !androidNative ? (
          <p className="modal-hint connection-lost__hint">
            {t("connection.browserHint")}
          </p>
        ) : null}
      </section>
    </div>
  );
}
