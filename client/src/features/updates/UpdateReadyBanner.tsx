import "./UpdateReadyBanner.css";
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

  if (!api || status?.estado !== "pronta") return null;
  const version = status.versao ?? "";

  return (
    <div
      className="update-ready-banner"
      role="status"
      data-testid="atualizacao-pronta"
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
    </div>
  );
}
