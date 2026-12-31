import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { joinApp } from "@/lib/runtime";
import { useApps } from "@/stores/apps";
import { useCall } from "@/stores/call";
import { appTitle, findCatalogApp } from "./catalog";
import "./apps.css";

interface Props {
  participantId: string;
}

/**
 * Controller icon shown in the presence indicators when the participant joined a
 * room activity. Hovering/focusing opens a small popover with the app name and a
 * button to join that game (or go back to it when already playing).
 */
export function AppActivityIcon({ participantId }: Props) {
  const { t } = useTranslation();
  const sessions = useApps((state) => state.sessions);
  const joinedId = useApps((state) => state.joinedId);
  const catalog = useApps((state) => state.catalog);
  const officialCatalog = useApps((state) => state.officialCatalog);
  const room = useCall((state) => state.room);
  const summary = useCall((state) =>
    state.rooms.find((item) => item.code === state.room?.code),
  );
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const closeTimer = useRef<number | null>(null);

  const session =
    sessions.find((item) =>
      item.participants.some((person) => person.id === participantId),
    ) ?? null;
  const app = session ? findCatalogApp(session.appId, catalog, officialCatalog) : null;

  const clearCloseTimer = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  useEffect(() => {
    if (!session || !app) setOpen(false);
  }, [session, app]);

  useEffect(
    () => () => {
      if (closeTimer.current !== null)
        window.clearTimeout(closeTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onViewport = () => setOpen(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onViewport);
    window.addEventListener("scroll", onViewport, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onViewport);
      window.removeEventListener("scroll", onViewport, true);
    };
  }, [open]);

  if (!session || !app) return null;

  const canUseApps = (summary ?? room)?.canUseApps !== false;
  const joined = joinedId === session.id;
  const appName = appTitle(app, t);
  const aria = t("apps.activity.aria", { app: appName });

  const show = () => {
    clearCloseTimer();
    setOpen(true);
  };
  const scheduleClose = () => {
    clearCloseTimer();
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      setOpen(false);
    }, 180);
  };

  const rect = open ? anchorRef.current?.getBoundingClientRect() : null;
  const width = 232;
  const above = rect ? rect.top > 150 : true;
  const left = rect
    ? Math.min(
        Math.max(8, window.innerWidth - width - 8),
        Math.max(8, rect.left + rect.width / 2 - width / 2),
      )
    : 8;
  const style = rect
    ? ({
        left,
        top: above ? rect.top - 8 : rect.bottom + 8,
        width,
        transform: above ? "translateY(-100%)" : undefined,
      } as CSSProperties)
    : { left, top: 8, width };

  const join = () => {
    if (!canUseApps) return;
    if (joined) useApps.getState().setPanelOpen(true);
    else joinApp(session.id);
    setOpen(false);
  };

  return (
    <>
      <span
        ref={anchorRef}
        className="status-icon status-icon-app"
        role="button"
        tabIndex={0}
        aria-label={aria}
        title={aria}
        data-testid={`activity-icon-${participantId}`}
        onMouseEnter={show}
        onMouseLeave={scheduleClose}
        onFocus={show}
        onBlur={scheduleClose}
        onClick={(event) => {
          event.stopPropagation();
          show();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            show();
          }
        }}
      >
        <Icon name="gamepad" size={16} />
      </span>
      {open &&
        createPortal(
          <div
            className="activity-popover"
            role="dialog"
            aria-label={aria}
            data-testid={`activity-popover-${participantId}`}
            style={style}
            onMouseEnter={show}
            onMouseLeave={scheduleClose}
            onClick={(event) => event.stopPropagation()}
          >
            <span className="activity-popover__eyebrow">
              {t("apps.activity.eyebrow")}
            </span>
            <strong className="activity-popover__name">{appName}</strong>
            <span className="activity-popover__host">
              {t("apps.center.host", {
                name: session.hostName || t("apps.panel.unknownHost"),
              })}
            </span>
            <button
              type="button"
              className="primary-button activity-popover__join"
              disabled={!canUseApps}
              onClick={join}
              data-testid={`activity-join-${participantId}`}
            >
              {joined ? t("apps.activity.back") : t("apps.activity.join")}
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}
