import { useTranslation } from "react-i18next";
import { joinApp } from "@/lib/runtime";
import { useApps } from "@/stores/apps";
import { appById } from "./catalog";
import "./apps.css";

export function AppInvite() {
  const { t } = useTranslation();
  const session = useApps((state) => state.session);
  const joined = useApps((state) => state.joined);
  const dismissed = useApps((state) => state.dismissedSessionId);
  if (!session || joined || dismissed === session.id) return null;
  const app = appById(session.appId);
  if (!app) return null;

  return (
    <section className="app-invite" data-testid="app-invite">
      <span
        className="app-invite__icon"
        style={{ background: app.accent }}
        aria-hidden="true"
      >
        {app.icon}
      </span>
      <div className="app-invite__copy">
        <strong>
          {t("apps.invite.opened", {
            name: session.hostName || t("apps.panel.unknownHost"),
            app: t(app.titleKey),
          })}
        </strong>
        <span>
          {t("apps.invite.participants", {
            count: session.participants.length,
          })}
        </span>
      </div>
      <div className="app-invite__actions">
        <button
          type="button"
          className="primary-button"
          onClick={() => joinApp(session.id)}
          data-testid="app-invite-join"
        >
          {t("apps.invite.join")}
        </button>
        <button
          type="button"
          className="secondary-button"
          onClick={() => useApps.getState().dismissInvite()}
          data-testid="app-invite-dismiss"
        >
          {t("apps.invite.dismiss")}
        </button>
      </div>
    </section>
  );
}
