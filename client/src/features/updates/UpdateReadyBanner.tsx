import "./UpdateReadyBanner.css";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { useUpdateStatus } from "./useUpdateStatus";

/**
 * A downloaded update must be visible without opening the settings. The app
 * installs it on quit; this chip also allows restarting now.
 */
export function UpdateReadyBanner() {
  const { t } = useTranslation();
  const api = getDesktopBridge()?.atualizacao;
  const status = useUpdateStatus();
  const [closed, setClosed] = useState(false);

  // A new version gets a new notice even if the previous one was dismissed.
  useEffect(() => setClosed(false), [status?.versao]);

  if (!api || status?.estado !== "pronta" || closed) return null;
  const version = status.versao ?? "";

  return (
    <div
      className="update-ready-banner"
      role="status"
      data-testid="update-ready"
    >
      <span>
        <strong>{t("updates.readyShort", { versao: version })}</strong>{" "}
        {t("updates.readyHint")}
      </span>
      <button
        type="button"
        className="update-ready-banner__restart"
        onClick={() => void api.instalar()}
      >
        {t("updates.restart")}
      </button>
      <button
        type="button"
        className="update-ready-banner__close"
        aria-label={t("common.close")}
        title={t("common.close")}
        data-testid="update-ready-close"
        onClick={() => setClosed(true)}
      >
        ×
      </button>
    </div>
  );
}
