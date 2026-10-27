import { useTranslation } from "react-i18next";
import { useAudio } from "@/stores/audio";

/** Aba Configuração do modal de entrada: ligar/desligar as notificações e o som delas. */
export function ConfiguracaoDeNotificacoes() {
  const { t } = useTranslation();
  const notificacoes = useAudio((estado) => estado.notificacoes);
  const somDasNotificacoes = useAudio((estado) => estado.somDasNotificacoes);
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
          checked={notificacoes}
          data-testid="notificacoes"
          onChange={(evento) => definirNotificacoes(evento.target.checked)}
        />
      </label>
      <label className={`hotkey-row option-row${notificacoes ? "" : " is-disabled"}`}>
        <span className="hotkey-label">
          {t("notifications.sound")}{" "}
          <small>{t("notifications.soundDetail")}</small>
        </span>
        <input
          type="checkbox"
          checked={somDasNotificacoes}
          disabled={!notificacoes}
          data-testid="som-das-notificacoes"
          onChange={(evento) => definirSomDasNotificacoes(evento.target.checked)}
        />
      </label>
      <p className="modal-hint">{t("notifications.localOnly")}</p>
    </div>
  );
}
