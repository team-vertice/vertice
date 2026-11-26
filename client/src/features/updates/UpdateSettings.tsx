import "./UpdateSettings.css";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { useUpdateStatus } from "./useUpdateStatus";

/**
 * Update section of the account settings. The actual download runs in the
 * background; this is where the person sees it and can restart to install.
 */
export function UpdateSettings() {
  const { t } = useTranslation();
  const api = getDesktopBridge()?.atualizacao;
  const status = useUpdateStatus();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!api) return null;

  const version = status?.versao ?? status?.versaoAtual ?? "";
  const percent = Math.max(0, Math.min(100, status?.percentual ?? 0));

  let text: string;
  switch (status?.estado) {
    case "verificando":
      text = t("updates.checking");
      break;
    case "disponivel":
      text = t("updates.available", { versao: version });
      break;
    case "baixando":
      text = t("updates.downloading", { versao: version, percentual: percent });
      break;
    case "pronta":
      text = t("updates.ready", { versao: version });
      break;
    case "instalando":
      text = t("updates.installing");
      break;
    case "atualizada":
      text = t("updates.upToDate", { versao: status.versaoAtual ?? version });
      break;
    case "erro":
      text = t("updates.error");
      break;
    case "indisponivel":
      text =
        status.motivo === "desenvolvimento"
          ? t("updates.development")
          : status.motivo === "sem-feed"
            ? t("updates.noFeed")
            : status.motivo === "appimage"
              ? t("updates.onlyAppImage")
              : t("updates.unavailable");
      break;
    default:
      text = t("updates.checking");
  }

  const check = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await api.verificar();
      if (response.estado === "erro" && response.erro) setError(response.erro);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };

  const install = async () => {
    setError(null);
    const response = await api.instalar();
    if (response?.error) setError(response.error);
  };

  const unsupported = status?.motivo === "desenvolvimento";

  return (
    <div
      className="server-settings update-settings"
      data-testid="config-atualizacoes"
    >
      <h3>{t("updates.title")}</h3>
      <p className="modal-hint" data-testid="estado-da-atualizacao">
        {text}
      </p>
      {status?.estado === "baixando" && (
        <progress
          className="update-progress"
          max={100}
          value={percent}
          aria-label={t("updates.downloading", { versao: version, percentual: percent })}
        />
      )}
      <div className="auth-actions">
        <button
          type="button"
          className="secondary-button"
          data-testid="verificar-atualizacao"
          disabled={
            busy ||
            unsupported ||
            status?.estado === "verificando" ||
            status?.estado === "baixando" ||
            status?.estado === "instalando"
          }
          onClick={() => void check()}
        >
          {status?.estado === "verificando"
            ? t("updates.checkingShort")
            : t("updates.check")}
        </button>
        {status?.estado === "pronta" && (
          <button
            type="button"
            className="primary-button"
            data-testid="instalar-atualizacao"
            onClick={() => void install()}
          >
            {status.motivo === "deb"
              ? t("updates.install")
              : t("updates.restart")}
          </button>
        )}
      </div>
      {error && (
        <p className="modal-hint update-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
