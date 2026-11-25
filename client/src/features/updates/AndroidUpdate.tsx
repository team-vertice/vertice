import "./AndroidUpdate.css";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  fetchDownloads,
  latestAndroidUpdate,
} from "@/lib/downloads/downloads";
import {
  atualizacaoAndroidDisponivel,
  infoDoAppAndroid,
  instalarAtualizacaoAndroid,
} from "@/lib/native/updates";
import { serverHttpAddress } from "@/lib/signaling/client";
import { version as packageVersion } from "../../../../package.json";

interface AvailableUpdate {
  version: string;
  url: string;
  sha512?: string;
}

/**
 * Checks the server catalogue and offers the Android APK. Android requires the
 * person to confirm the system installer, so "automatic" means checking and
 * downloading without opening the panel; the final install is one tap.
 */
export function AndroidUpdate() {
  const { t } = useTranslation();
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);
  const [downloading, setDownloading] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!atualizacaoAndroidDisponivel()) return;
    let alive = true;
    const controller = new AbortController();
    const id = window.setTimeout(() => {
      void (async () => {
        const info = await infoDoAppAndroid();
        const current = info?.versionName ?? packageVersion;
        const downloads = await fetchDownloads(
          serverHttpAddress(),
          controller.signal,
        );
        if (!alive || controller.signal.aborted || !downloads) return;
        const latest = latestAndroidUpdate(downloads.links, current);
        if (!latest?.version) return;
        setUpdate({
          version: latest.version,
          url: new URL(latest.url, serverHttpAddress()).href,
          sha512: latest.sha512,
        });
      })();
    }, 4000);
    return () => {
      alive = false;
      controller.abort();
      window.clearTimeout(id);
    };
  }, []);

  if (!update || dismissed) return null;

  const install = async () => {
    if (downloading !== null) return;
    setError(null);
    setDownloading(0);
    try {
      const result = await instalarAtualizacaoAndroid(
        update.url,
        update.sha512,
        (percent) => setDownloading(Math.max(0, Math.min(100, percent))),
      );
      if (result.needsPermission) {
        setError(t("updates.androidPermission"));
      } else if (result.error) {
        setError(t("updates.androidError", { motivo: result.error }));
      }
    } catch (cause) {
      setError(
        t("updates.androidError", {
          motivo: cause instanceof Error ? cause.message : String(cause),
        }),
      );
    } finally {
      setDownloading(null);
    }
  };

  return (
    <aside
      className="android-update-banner"
      role="status"
      data-testid="android-update"
    >
      <span className="android-update-banner__copy">
        <strong>
          {t("updates.androidAvailable", { versao: update.version })}
        </strong>
        {downloading !== null && (
          <small data-testid="android-update-progress">
            {t("updates.androidDownloading", { percentual: downloading })}
          </small>
        )}
        {error && (
          <small className="android-update-banner__error" role="alert">
            {error}
          </small>
        )}
      </span>
      <button
        type="button"
        className="android-update-banner__install"
        data-testid="install-android-update"
        disabled={downloading !== null}
        onClick={() => void install()}
      >
        {downloading !== null
          ? t("updates.androidDownloadingShort")
          : t("updates.installNow")}
      </button>
      <button
        type="button"
        className="android-update-banner__close"
        aria-label={t("downloads.close")}
        onClick={() => setDismissed(true)}
      >
        ×
      </button>
    </aside>
  );
}
