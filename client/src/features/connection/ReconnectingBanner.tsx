import "./ReconnectingBanner.css";
import { useTranslation } from "react-i18next";
import { reconectarAgora } from "@/lib/runtime";
import { useCall } from "@/stores/call";

/**
 * Immediate feedback while the signaling channel is being re-established.
 * The full recovery screen only appears when the call is dismantled; without
 * this pill a half-open socket looks exactly like a frozen app.
 */
export function AvisoDeReconexao() {
  const { t } = useTranslation();
  const situacao = useCall((state) => state.connection);

  if (situacao !== "reconectando") return null;

  return (
    <div
      className="reconnecting-banner"
      role="status"
      data-testid="aviso-de-reconexao"
    >
      <i aria-hidden="true" />
      <span>{t("connection.reconnectingBanner")}</span>
      <button
        type="button"
        className="reconnecting-banner__retry"
        onClick={() => reconectarAgora()}
      >
        {t("connection.retry")}
      </button>
    </div>
  );
}
