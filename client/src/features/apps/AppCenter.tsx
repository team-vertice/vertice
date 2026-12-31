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
  const session = useApps((state) => state.session);
  const joined = useApps((state) => state.joined);
  const canUseApps = (summary ?? room)?.canUseApps !== false;
  const activeApp = session ? appById(session.appId) : null;
  const canEnd = Boolean(
    session && (session.hostId === myId || room?.manage),
  );

  const enterActive = () => {
    if (!session) return;
    if (joined) useApps.getState().setPanelOpen(true);
    else joinApp(session.id);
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

        {session && activeApp && (
          <section className="app-active" data-testid="app-active">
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
                    name: session.hostName || t("apps.panel.unknownHost"),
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
                onClick={enterActive}
                disabled={!canUseApps}
                data-testid="app-active-enter"
              >
                {joined ? t("apps.center.backToApp") : t("apps.center.join")}
              </button>
              {canEnd && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => endApp(session.id)}
                  data-testid="app-active-end"
                >
                  {t("apps.center.end")}
                </button>
              )}
            </div>
          </section>
        )}

        <div className="app-grid">
          {APP_CATALOG.map((app) => {
            const isActive = session?.appId === app.id;
            const blockedByOther = Boolean(session && !isActive);
            const disabled = !room || !canUseApps || Boolean(session);
            return (
              <article
                key={app.id}
                className={`app-card${isActive ? " is-active" : ""}`}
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
                  {isActive
                    ? t("apps.center.running")
                    : blockedByOther
                      ? t("apps.center.otherActive")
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
