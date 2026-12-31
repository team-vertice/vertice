import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { endApp, joinApp, startApp } from "@/lib/runtime";
import { useApps } from "@/stores/apps";
import { useCall } from "@/stores/call";
import { APP_CATALOG, appById } from "./catalog";
import "./apps.css";

interface Props {
  open: boolean;
  onClose: () => void;
}

export function AppCenter({ open, onClose }: Props) {
  const { t } = useTranslation();
  const room = useCall((state) => state.room);
  const myId = useCall((state) => state.myId);
  const summary = useCall((state) =>
    state.rooms.find((item) => item.code === state.room?.code),
  );
  const sessions = useApps((state) => state.sessions);
  const joinedId = useApps((state) => state.joinedId);
  const canUseApps = (summary ?? room)?.canUseApps !== false;

  const enter = (sessionId: string) => {
    if (joinedId === sessionId) useApps.getState().setPanelOpen(true);
    else joinApp(sessionId);
    onClose();
  };

  const start = (appId: string) => {
    startApp(appId);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("apps.center.title")}
      eyebrow={t("apps.center.eyebrow")}
      description={t("apps.center.description")}
      className="app-center"
      testId="app-center"
    >
      <div className="app-center__body">
        {!room && (
          <p className="app-center__notice">{t("apps.center.needsRoom")}</p>
        )}
        {room && !canUseApps && (
          <p className="app-center__notice" data-testid="app-no-permission">
            {t("apps.center.noPermission")}
          </p>
        )}

        {sessions.length > 0 && (
          <section className="app-active" data-testid="app-active">
            {sessions.map((session) => {
              const activeApp = appById(session.appId);
              if (!activeApp) return null;
              const joined = joinedId === session.id;
              const canEnd = session.hostId === myId || Boolean(room?.manage);
              return (
                <div
                  className="app-active__row"
                  data-testid={`app-active-${session.id}`}
                  key={session.id}
                >
                  <div className="app-active__identity">
                    <span
                      className="app-active__icon"
                      style={{ background: activeApp.accent }}
                      aria-hidden="true"
                    >
                      {activeApp.icon}
                    </span>
                    <div>
                      <span className="app-active__eyebrow">
                        {t("apps.center.active")}
                      </span>
                      <strong>{t(activeApp.titleKey)}</strong>
                      <small>
                        {t("apps.center.host", {
                          name:
                            session.hostName || t("apps.panel.unknownHost"),
                        })}{" "}
                        ·{" "}
                        {t("apps.center.inSession", {
                          count: session.participants.length,
                        })}
                      </small>
                    </div>
                  </div>
                  <div className="app-active__actions">
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => enter(session.id)}
                      disabled={!canUseApps}
                      data-testid={`app-active-enter-${session.id}`}
                    >
                      {joined
                        ? t("apps.center.backToApp")
                        : t("apps.center.joinGame")}
                    </button>
                    {canEnd && (
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => endApp(session.id)}
                        data-testid={`app-active-end-${session.id}`}
                      >
                        {t("apps.center.end")}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        )}

        <div className="app-grid">
          {APP_CATALOG.map((app) => {
            const activeCount = sessions.filter(
              (item) => item.appId === app.id,
            ).length;
            const disabled = !room || !canUseApps;
            return (
              <article
                key={app.id}
                className={`app-card${activeCount > 0 ? " is-active" : ""}`}
                data-testid={`app-card-${app.id}`}
              >
                <div className="app-card__top">
                  <span
                    className="app-card__icon"
                    style={{ background: app.accent }}
                    aria-hidden="true"
                  >
                    {app.icon}
                  </span>
                  <div className="app-card__copy">
                    <span className="app-card__eyebrow">
                      {t("apps.center.sandboxBadge")}
                    </span>
                    <h3>{t(app.titleKey)}</h3>
                  </div>
                </div>
                <p className="app-card__description">
                  {t(app.descriptionKey)}
                </p>
                <div className="app-card__meta">
                  <span>{t(app.playersKey)}</span>
                </div>
                <button
                  type="button"
                  className="primary-button app-card__action"
                  disabled={disabled}
                  onClick={() => start(app.id)}
                  data-testid={`app-action-${app.id}`}
                >
                  {activeCount > 0
                    ? t("apps.center.startAnother")
                    : t("apps.center.start")}
                </button>
              </article>
            );
          })}
        </div>

        <p className="app-center__footnote">
          {t("apps.center.sandboxNote")}
        </p>
      </div>
    </Modal>
  );
}
