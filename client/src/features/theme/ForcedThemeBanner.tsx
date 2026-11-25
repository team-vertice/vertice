import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/stores/theme";

export function ForcedThemeBanner() {
  const { t } = useTranslation();
  const forced = useTheme((state) => state.forced);
  const dismissForced = useTheme((state) => state.dismissForced);
  const [closed, setClosed] = useState(false);

  // A new event gets a new notice even if the previous one was closed.
  useEffect(() => setClosed(false), [forced?.key]);

  if (!forced || closed) return null;
  return (
    <div className="forced-theme-banner" role="status" data-testid="forced-theme">
      <span>{t("theme.store.forcedHint")}</span>
      <button
        type="button"
        className="theme-button"
        onClick={() => dismissForced()}
      >
        {t("theme.store.keepMine")}
      </button>
      <button
        type="button"
        className="forced-theme-banner__close"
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
