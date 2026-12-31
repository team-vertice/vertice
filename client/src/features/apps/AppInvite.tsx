import { useTranslation } from "react-i18next";
import { joinApp } from "@/lib/runtime";
import { useApps } from "@/stores/apps";
import { appTitle, findCatalogApp } from "./catalog";
import "./apps.css";

export function AppInvite() {
  const { t } = useTranslation();
  const sessions = useApps((state) => state.sessions);
  const joinedId = useApps((state) => state.joinedId);
  const dismissed = useApps((state) => state.dismissed);
  const catalog = useApps((state) => state.catalog);
  const officialCatalog = useApps((state) => state.officialCatalog);
  if (joinedId) return null;
  const visible = sessions.filter(
    (session) =>
      session.id !== joinedId &&
      !dismissed.includes(session.id) &&
      findCatalogApp(session.appId, catalog, officialCatalog),
  );
  if (visible.length === 0) return null;

  return (
    <div className="app-invites" data-testid="app-invite">
      {visible.map((session) => {
        const app = findCatalogApp(session.appId, catalog, officialCatalog);
        if (!app) return null;
        return (
          <section className="app-invite" key={session.id}>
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
                  app: appTitle(app, t),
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
                data-testid={`app-invite-join-${session.id}`}
              >
                {t("apps.invite.join")}
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={() => useApps.getState().dismissInvite(session.id)}
                data-testid={`app-invite-dismiss-${session.id}`}
              >
                {t("apps.invite.dismiss")}
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
