import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  centralComplete,
  centralStart,
  centralUrl,
  navigateCentralWindow,
  openCentralWindow,
  waitForCentralCode,
} from "@/lib/accounts/central";
import { signalingChannel } from "@/lib/runtime";
import { serverHttpAddress } from "@/lib/signaling/client";
import "./CentralAccountLink.css";

/**
 * Links the account signed into this community to the official account. The
 * official window is where the person signs in and consents; this component
 * only opens it and hands the one-time code to the community server.
 */
export function CentralAccountLink({
  handle = "",
  linked = null,
}: {
  handle?: string;
  linked?: { displayName?: string | null; username?: string | null } | null;
}) {
  const { t, i18n } = useTranslation();
  const official = centralUrl();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (!official) return null;
  try {
    if (new URL(official).origin === new URL(serverHttpAddress()).origin)
      return null;
  } catch {
    return null;
  }

  const start = async () => {
    const popup = openCentralWindow();
    if (!popup) {
      setError(t("auth.central.windowBlocked"));
      return;
    }
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const localToken = signalingChannel().token;
      if (!localToken) throw new Error(t("auth.central.localSession"));
      const started = await centralStart("link", localToken, i18n.language);
      navigateCentralWindow(popup, started.url);
      const code = await waitForCentralCode(
        popup,
        new URL(started.url).origin,
        started.state,
      );
      popup.close();
      const result = await centralComplete(started.state, code, localToken);
      setDone(result.displayName || result.username || handle);
    } catch (cause) {
      popup.close();
      const key = String((cause as Error)?.message ?? "");
      setError(
        key === "central-window-closed"
          ? t("auth.central.windowClosed")
          : key === "central-window-expired"
            ? t("auth.central.windowExpired")
            : String((cause as Error)?.message ?? cause),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="central-link" data-testid="central-account-link">
      <div className="central-link__head">
        <div>
          <strong>{t("auth.central.title")}</strong>
          <p className="modal-hint">{t("auth.central.linkHint")}</p>
        </div>
        {!busy && !linked && !done && (
          <button
            type="button"
            className="secondary-button"
            data-testid="central-link-open"
            onClick={() => void start()}
          >
            {t("auth.central.linkAction")}
          </button>
        )}
      </div>
      {busy && (
        <p className="central-link__busy" role="status">
          {t("auth.central.windowWaiting")}
        </p>
      )}
      {done && !busy && (
        <p className="central-link__ok" role="status">
          {t("auth.central.success", { name: done })}
        </p>
      )}
      {linked && !done && !busy && (
        <p className="central-link__ok" role="status">
          {t("auth.central.already", {
            name: linked.displayName || linked.username || "",
          })}
        </p>
      )}
      {error && (
        <p className="central-link__error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
