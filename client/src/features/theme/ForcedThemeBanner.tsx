import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/stores/theme";
import "./ForcedThemeBanner.css";

export function ForcedThemeBanner() {
  const { t } = useTranslation();
  const forced = useTheme((state) => state.forced);
  const dismissForced = useTheme((state) => state.dismissForced);
  const [closed, setClosed] = useState(false);

  // A new event gets a new notice even if the previous one was closed.
  useEffect(() => setClosed(false), [forced?.key]);

  if (!forced || closed) return null;
  return (
    <div
      className="forced-theme-toast"
      role="status"
      aria-live="polite"
      data-testid="forced-theme"
    >
      <span className="forced-theme-toast__icon" aria-hidden="true">
        ✦
      </span>
      <div className="forced-theme-toast__body">
        <strong>{t("theme.store.forcedTitle")}</strong>
        <p>{t("theme.store.forcedHint")}</p>
        <button
          type="button"
          className="link-button forced-theme-toast__action"
          onClick={() => dismissForced()}
        >
          {t("theme.store.keepMine")}
        </button>
      </div>
      <button
        type="button"
        className="forced-theme-toast__close"
        aria-label={t("theme.store.closeNotice")}
        title={t("theme.store.closeNotice")}
        data-testid="forced-theme-close"
        onClick={() => setClosed(true)}
      >
        ×
      </button>
    </div>
  );
}
