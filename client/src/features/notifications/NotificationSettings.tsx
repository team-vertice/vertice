import { useTranslation } from "react-i18next";
import { getDesktopBridge } from "@/lib/desktop/bridge";
import { useAudio } from "@/stores/audio";

/**
 * Input modal configuration tab: turn on/off notifications and their sound.
 */
export function NotificationSettings() {
  const { t } = useTranslation();
  const notifications = useAudio((state) => state.notifications);
  const notificationSound = useAudio((state) => state.notificationSound);
  const { setNotifications, setNotificationSound } = useAudio.getState();

  return (
    <div className="hotkeys" data-testid="notification-settings">
      <h3 className="config-title">{t("notifications.title")}</h3>
      <label className="hotkey-row option-row">
        <span className="hotkey-label">
          {t("notifications.messages")}{" "}
          <small>{t("notifications.messagesDetail")}</small>
        </span>
        <input
          type="checkbox"
          checked={notifications}
          data-testid="notifications"
          onChange={(event) => {
            const value = event.target.checked;
            setNotifications(value);
            void getDesktopBridge()?.salvarPreferencias?.({
              notifications: value,
            });
          }}
        />
      </label>
      <label className={`hotkey-row option-row${notifications ? "" : " is-disabled"}`}>
        <span className="hotkey-label">
          {t("notifications.sound")}{" "}
          <small>{t("notifications.soundDetail")}</small>
        </span>
        <input
          type="checkbox"
          checked={notificationSound}
          disabled={!notifications}
          data-testid="notification-sound"
          onChange={(event) => {
            const value = event.target.checked;
            setNotificationSound(value);
            void getDesktopBridge()?.salvarPreferencias?.({
              notificationSound: value,
            });
          }}
        />
      </label>
      <p className="modal-hint">{t("notifications.localOnly")}</p>
    </div>
  );
}
