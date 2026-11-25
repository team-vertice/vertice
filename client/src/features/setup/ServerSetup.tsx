import "./ServerSetup.css";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  normalizeServerUrl,
  saveServer,
  defaultServer,
  verifyVerticeServer,
} from "@/lib/server-url";

/**
 * First screen of the Android app: where is the server?
 *
 * The address is kept in the WebView's localStorage; the app reloads against it
 * while continuing to load the bundled client, so the native plugins stay
 * available.
 */
export function ServerSetup({ onConnect }: { onConnect?: () => void }) {
  const { t } = useTranslation();
  const [address, setAddress] = useState(() => defaultServer());
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async (event: FormEvent) => {
    event.preventDefault();
    const normalized = normalizeServerUrl(address);
    if (!normalized) {
      setError(t("serverSetup.invalid"));
      return;
    }
    setChecking(true);
    setError(null);
    const result = await verifyVerticeServer(normalized);
    if (result !== "ok") {
      setChecking(false);
      setError(
        t(
          result === "timeout"
            ? "serverSetup.timeout"
            : "serverSetup.notVertice",
        ),
      );
      return;
    }
    saveServer(normalized);
    (onConnect ?? (() => location.reload()))();
  };

  return (
    <main className="server-setup" data-testid="server-setup">
      <section className="server-setup__card">
        <div className="server-setup__brand">
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <strong className="brand-name">Vértice</strong>
        </div>
        <span className="eyebrow">{t("serverSetup.eyebrow")}</span>
        <h1>{t("serverSetup.title")}</h1>
        <p>{t("serverSetup.description")}</p>

        <form onSubmit={(event) => void connect(event)}>
          <label htmlFor="serverSetupAddress">
            {t("serverSetup.address")}
          </label>
          <input
            id="serverSetupAddress"
            type="text"
            inputMode="url"
            autoComplete="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder={t("serverSetup.placeholder")}
            value={address}
            autoFocus
            data-testid="server-address"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "serverSetupError" : undefined}
            onChange={(event) => setAddress(event.target.value)}
          />
          {error && (
            <p
              id="serverSetupError"
              className="server-setup__error"
              role="alert"
              data-testid="server-error"
            >
              {error}
            </p>
          )}
          <button
            type="submit"
            className="primary-button"
            disabled={checking || !address.trim()}
            data-testid="connect-to-server"
          >
            {checking
              ? t("serverSetup.checking")
              : t("serverSetup.connect")}
          </button>
        </form>
        <p className="server-setup__hint">{t("serverSetup.hint")}</p>
      </section>
    </main>
  );
}
