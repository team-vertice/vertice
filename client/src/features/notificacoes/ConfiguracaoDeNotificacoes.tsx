import { useTranslation } from "react-i18next";
import { useAudio } from "@/stores/audio";

/**
 * Input modal configuration tab: turn on/off notifications and their sound.
 */
export function ConfiguracaoDeNotificacoes() {
  const { t } = useTranslation();
  const notifications = useAudio((state) => state.notificacoes);
  const somDasNotificacoes = useAudio((state) => state.somDasNotificacoes);
  const { definirNotificacoes, definirSomDasNotificacoes } = useAudio.getState();

  return (
    <div className="hotkeys" data-testid="configuracao-de-notificacoes">
      <h3 className="config-titulo">{t("notifications.title")}</h3>
      <label className="hotkey-row option-row">
        <span className="hotkey-label">
          {t("notifications.messages")}{" "}
          <small>{t("notifications.messagesDetail")}</small>
        </span>
        <input
          type="checkbox"
          checked={notifications}
          data-testid="notificacoes"
          onChange={(event) => definirNotificacoes(event.target.checked)}
        />
      </label>
      <label className={`hotkey-row option-row${notifications ? "" : " is-disabled"}`}>
        <span className="hotkey-label">
          {t("notifications.sound")}{" "}
          <small>{t("notifications.soundDetail")}</small>
        </span>
        <input
          type="checkbox"
          checked={somDasNotificacoes}
          disabled={!notifications}
          data-testid="som-das-notificacoes"
          onChange={(event) => definirSomDasNotificacoes(event.target.checked)}
        />
      </label>
      <p className="modal-hint">{t("notifications.localOnly")}</p>
    </div>
  );
}
