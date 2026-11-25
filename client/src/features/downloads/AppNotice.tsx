import "./AppNotice.css";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import {
  fetchDownloads,
  initialChoice,
  browserSystem,
  type ServerDownloads,
} from "@/lib/downloads/downloads";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { isAndroidNativeApp } from "@/lib/native/background";
import { serverHttpAddress } from "@/lib/signaling/client";

// Only once per session (the tab): marked when the warning appears, not when it is
// closed — reloading the page does not bring it back.
const ALREADY_SHOWN = "vertice-aviso-do-app";

const alreadyShown = (): boolean => {
  try {
    return sessionStorage.getItem(ALREADY_SHOWN) === "1";
  } catch {
    return false;
  }
};
const markShown = (): void => {
  try {
    sessionStorage.setItem(ALREADY_SHOWN, "1");
  } catch {
    /*
     * no storage: may reappear; it is just an invitation
     */
  }
};

interface Props {
  /**
   * Server HTTP address, where the links come from.
   */
  server?: () => string;
}

/**
 * Banner at the top of the screen. Browser-only: it invites you to download the
 * app with the installer for the person's already chosen system. The Electron app
 * has its own updater and settings, so it never shows this banner.
 */
export function AppNotice({
  server: serverAddress = serverHttpAddress,
}: Props) {
  const { t } = useTranslation();
  const [data, setData] = useState<ServerDownloads | null>(null);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const bridge = getDesktopBridge();
  // This banner belongs to the website. The desktop app has its own update
  // screen and, on Linux, its own deb/AppImage flow: showing "download the
  // app" (or a web version notice) inside Electron is always wrong. The
  // user-agent fallback also covers a window opened without the preload.
  const electron =
    Boolean(bridge) || /\bElectron\//i.test(navigator.userAgent);
  const system = bridge
    ? null
    : isAndroidNativeApp()
      ? null
      : browserSystem(navigator.userAgent);

  useEffect(() => {
    if (electron) return;
    if (alreadyShown()) return;
    // iPhone/iPad have no app; Android does.
    if (!system) return;
    const controller = new AbortController();
    void fetchDownloads(serverAddress(), controller.signal).then((received) => {
      if (!received || controller.signal.aborted || received.links.length === 0)
        return;
      const choice = initialChoice(received.links, system);
      // On Android, never offer a Windows/Linux file just because the APK has
      // not been uploaded yet.
      if (!choice || (system === "android" && choice.system !== "android"))
        return;
      markShown();
      setData(received);
      setSelected(choice.id);
      setOpen(true);
    });
    return () => controller.abort();
    // A mount search: system and mode do not change during the session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!open) return;
    document.body.classList.add("with-app-notice");
    return () => document.body.classList.remove("with-app-notice");
  }, [open]);

  const link = useMemo(
    () => data?.links.find((item) => item.id === selected) ?? null,
    [data, selected],
  );
  if (electron || !open || !data || !link) return null;

  return (
    <aside className="app-notice" role="status" data-testid="app-notice">
      <span className="app-notice-text">
        {t("downloads.invite")}
      </span>
      <select
        className="app-notice-select"
        aria-label={t("downloads.system")}
        data-testid="app-notice-system"
        value={link.id}
        onChange={(event) => setSelected(event.target.value)}
      >
        {data.links.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
      <a
        className="app-notice-button"
        href={link.url}
        target="_blank"
        rel="noreferrer noopener"
        data-testid="app-notice-download"
      >
        {t("downloads.download")}
      </a>
      <button
        type="button"
        className="app-notice-close"
        aria-label={t("downloads.close")}
        onClick={() => setOpen(false)}
      >
        <Icon name="close" size={14} />
      </button>
    </aside>
  );
}
