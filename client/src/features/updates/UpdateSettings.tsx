import "./UpdateSettings.css";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { useUpdateStatus } from "./useUpdateStatus";

/**
 * Update section of the account settings. The actual download runs in the
 * background; this is where the person sees it and can restart to install.
 */
export function ConfiguracaoDeAtualizacoes() {
  const { t } = useTranslation();
  const api = getDesktopBridge()?.atualizacao;
  const status = useUpdateStatus();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  if (!api) return null;

  const versao = status?.versao ?? status?.versaoAtual ?? "";
  const percentual = Math.max(0, Math.min(100, status?.percentual ?? 0));

  let texto: string;
  switch (status?.estado) {
    case "verificando":
      texto = t("updates.checking");
      break;
    case "disponivel":
      texto = t("updates.available", { versao });
      break;
    case "baixando":
      texto = t("updates.downloading", { versao, percentual });
      break;
    case "pronta":
      texto = t("updates.ready", { versao });
      break;
    case "instalando":
      texto = t("updates.installing");
      break;
    case "atualizada":
      texto = t("updates.upToDate", { versao: status.versaoAtual ?? versao });
      break;
    case "erro":
      texto = t("updates.error");
      break;
    case "indisponivel":
      texto =
        status.motivo === "desenvolvimento"
          ? t("updates.development")
          : status.motivo === "sem-feed"
            ? t("updates.noFeed")
            : status.motivo === "appimage"
              ? t("updates.onlyAppImage")
              : t("updates.unavailable");
      break;
    default:
      texto = t("updates.checking");
  }

  const verificar = async () => {
    setOcupado(true);
    setErro(null);
    try {
      const resposta = await api.verificar();
      if (resposta.estado === "erro" && resposta.erro) setErro(resposta.erro);
    } catch (failure) {
      setErro(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setOcupado(false);
    }
  };

  const instalar = async () => {
    setErro(null);
    const resposta = await api.instalar();
    if (resposta?.error) setErro(resposta.error);
  };

  const semSuporte = status?.motivo === "desenvolvimento";

  return (
    <div
      className="server-settings update-settings"
      data-testid="config-atualizacoes"
    >
      <h3>{t("updates.title")}</h3>
      <p className="modal-hint" data-testid="estado-da-atualizacao">
        {texto}
      </p>
      {status?.estado === "baixando" && (
        <progress
          className="update-progress"
          max={100}
          value={percentual}
          aria-label={t("updates.downloading", { versao, percentual })}
        />
      )}
      <div className="auth-actions">
        <button
          type="button"
          className="secondary-button"
          data-testid="verificar-atualizacao"
          disabled={
            ocupado ||
            semSuporte ||
            status?.estado === "verificando" ||
            status?.estado === "baixando" ||
            status?.estado === "instalando"
          }
          onClick={() => void verificar()}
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
            onClick={() => void instalar()}
          >
            {status.motivo === "deb"
              ? t("updates.install")
              : t("updates.restart")}
          </button>
        )}
      </div>
      {erro && (
        <p className="modal-hint update-error" role="alert">
          {erro}
        </p>
      )}
    </div>
  );
}
