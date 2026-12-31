import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { endApp, joinApp, startApp } from "@/lib/runtime";
import {
  approveCommunityApp,
  fetchAppCatalog,
  fetchAppSubmissions,
  rejectCommunityApp,
  removeCommunityApp,
  setCommunityAppDisabled,
  uploadCommunityApp,
  type AppSubmissions,
  type ManagedCommunityApp,
} from "@/lib/apps/client";
import { useApps } from "@/stores/apps";
import { useCall } from "@/stores/call";
import {
  appById,
  appDescription,
  appPlayers,
  appTitle,
} from "./catalog";
import "./apps.css";

interface Props {
  open: boolean;
  onClose: () => void;
}

const KNOWN_UPLOAD_ERRORS = new Set([
  "too-large",
  "invalid",
  "pending",
  "limit",
  "sem-permissao",
  "nao-autenticado",
  "modo-local",
]);

function useErrorText(translate: unknown) {
  const t = translate as (key: string) => string;
  return useCallback(
    (error: unknown): string => {
      const code =
        error && typeof error === "object" && "code" in error
          ? String((error as { code?: unknown }).code ?? "")
          : "";
      const detail = error instanceof Error ? error.message : "";
      if (KNOWN_UPLOAD_ERRORS.has(code)) {
        const translated = t(`apps.community.errors.${code}`);
        return code === "invalid" && detail
          ? `${translated} (${detail})`
          : translated;
      }
      return detail || t("apps.community.errors.generic");
    },
    [t],
  );
}

export function AppCenter({ open, onClose }: Props) {
  const { t } = useTranslation();
  const room = useCall((state) => state.room);
  const myId = useCall((state) => state.myId);
  const profile = useCall((state) => state.profile);
  const summary = useCall((state) =>
    state.rooms.find((item) => item.code === state.room?.code),
  );
  const catalog = useApps((state) => state.catalog);
  const sessions = useApps((state) => state.sessions);
  const joinedId = useApps((state) => state.joinedId);
  const canUseApps = (summary ?? room)?.canUseApps !== false;
  const canSubmit = Boolean(profile && (profile.id || profile.owner));

  const [submissions, setSubmissions] = useState<AppSubmissions | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const translate = t as unknown as (key: string) => string;
  const errorText = useErrorText(t);

  const refreshCatalog = useCallback(async () => {
    try {
      const data = await fetchAppCatalog();
      useApps.getState().setServerCatalog(data.apps, data.revision);
    } catch {
      /* older servers or offline: keep the built-in catalog */
    }
  }, []);

  const refreshSubmissions = useCallback(async () => {
    if (!canSubmit) {
      setSubmissions(null);
      return;
    }
    try {
      setSubmissions(await fetchAppSubmissions());
    } catch {
      setSubmissions(null);
    }
  }, [canSubmit]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setFeedback(null);
    void fetchAppCatalog()
      .then((data) => {
        if (alive) useApps.getState().setServerCatalog(data.apps, data.revision);
      })
      .catch(() => undefined);
    if (canSubmit) {
      void fetchAppSubmissions()
        .then((data) => {
          if (alive) setSubmissions(data);
        })
        .catch(() => {
          if (alive) setSubmissions(null);
        });
    } else {
      setSubmissions(null);
    }
    return () => {
      alive = false;
    };
  }, [open, canSubmit]);

  const enter = (sessionId: string) => {
    if (joinedId === sessionId) useApps.getState().setPanelOpen(true);
    else joinApp(sessionId);
    onClose();
  };

  const start = (appId: string) => {
    startApp(appId);
    onClose();
  };

  const upload = async (file: File | null | undefined) => {
    if (!file) return;
    setBusy("upload");
    setFeedback(null);
    try {
      const result = await uploadCommunityApp(file);
      setFeedback({
        kind: "ok",
        text: t(
          result.status === "approved"
            ? "apps.community.published"
            : "apps.community.submitted",
        ),
      });
      await refreshCatalog();
      await refreshSubmissions();
    } catch (error) {
      setFeedback({ kind: "error", text: errorText(error) });
    } finally {
      setBusy(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const runModeration = async (
    key: string,
    action: () => Promise<void>,
    successKey: string,
  ) => {
    setBusy(key);
    setFeedback(null);
    try {
      await action();
      setFeedback({ kind: "ok", text: translate(successKey) });
      await refreshCatalog();
      await refreshSubmissions();
    } catch (error) {
      setFeedback({ kind: "error", text: errorText(error) });
    } finally {
      setBusy(null);
    }
  };

  const managedPublished = useMemo<ManagedCommunityApp[]>(
    () => (submissions?.managed ?? []).filter((item) => item.status !== "pending"),
    [submissions],
  );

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
              const activeApp = appById(session.appId, catalog);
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
                      <strong>{appTitle(activeApp, t)}</strong>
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
          {catalog.map((app) => {
            const activeCount = sessions.filter(
              (item) => item.appId === app.id,
            ).length;
            const disabled = !room || !canUseApps;
            const meta = [appPlayers(app, t), app.author ? t("apps.center.by", { name: app.author }) : ""]
              .filter(Boolean)
              .join(" · ");
            return (
              <article
                key={app.id}
                className={`app-card${activeCount > 0 ? " is-active" : ""}${
                  app.source === "community" ? " is-community" : ""
                }`}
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
                      {t(
                        app.source === "community"
                          ? "apps.center.communityBadge"
                          : "apps.center.sandboxBadge",
                      )}
                    </span>
                    <h3>{appTitle(app, t)}</h3>
                  </div>
                </div>
                <p className="app-card__description">
                  {appDescription(app, t)}
                </p>
                <div className="app-card__meta">
                  <span>{meta}</span>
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

        {(canSubmit || submissions) && (
          <section className="app-community" data-testid="app-community">
            <div className="app-community__head">
              <div className="app-community__intro">
                <span className="app-community__eyebrow">
                  {t("apps.community.eyebrow")}
                </span>
                <strong>{t("apps.community.title")}</strong>
                <p>{t("apps.community.hint")}</p>
              </div>
              {canSubmit && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".zip,application/zip"
                    className="app-community__file"
                    data-testid="app-upload-input"
                    onChange={(event) => void upload(event.target.files?.[0])}
                  />
                  <button
                    type="button"
                    className="primary-button app-community__upload"
                    disabled={Boolean(busy)}
                    onClick={() => fileInputRef.current?.click()}
                    data-testid="app-upload-button"
                  >
                    {busy === "upload"
                      ? t("apps.community.uploading")
                      : t("apps.community.upload")}
                  </button>
                </>
              )}
            </div>

            {feedback && (
              <p
                className={`app-community__feedback is-${feedback.kind}`}
                role="status"
                data-testid="app-community-feedback"
              >
                {feedback.text}
              </p>
            )}

            {(submissions?.pending?.length ?? 0) > 0 && (
              <div className="app-community__list" data-testid="app-pending-list">
                <span className="app-community__subtitle">
                  {submissions?.canManage
                    ? t("apps.community.pendingModeration")
                    : t("apps.community.myPending")}
                </span>
                {submissions?.pending.map((item) => (
                  <div
                    className="app-community__row"
                    key={item.id}
                    data-testid={`app-pending-${item.id}`}
                  >
                    <span
                      className="app-community__icon"
                      style={{ background: item.color || "var(--lime)" }}
                      aria-hidden="true"
                    >
                      {item.icon || "🧩"}
                    </span>
                    <div className="app-community__copy">
                      <strong>{item.name}</strong>
                      <small>
                        {[
                          `v${item.version}`,
                          item.author,
                          t("apps.community.waiting"),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </div>
                    {submissions?.canManage && (
                      <div className="app-community__actions">
                        <button
                          type="button"
                          className="primary-button"
                          disabled={Boolean(busy)}
                          onClick={() =>
                            void runModeration(
                              `approve:${item.id}`,
                              () => approveCommunityApp(item.id),
                              "apps.community.approved",
                            )
                          }
                          data-testid={`app-approve-${item.id}`}
                        >
                          {t("apps.community.approve")}
                        </button>
                        <button
                          type="button"
                          className="secondary-button"
                          disabled={Boolean(busy)}
                          onClick={() =>
                            void runModeration(
                              `reject:${item.id}`,
                              () => rejectCommunityApp(item.id),
                              "apps.community.rejected",
                            )
                          }
                          data-testid={`app-reject-${item.id}`}
                        >
                          {t("apps.community.reject")}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {submissions?.canManage && managedPublished.length > 0 && (
              <div className="app-community__list" data-testid="app-managed-list">
                <span className="app-community__subtitle">
                  {t("apps.community.manageTitle")}
                </span>
                {managedPublished.map((item) => (
                  <div
                    className="app-community__row"
                    key={item.id}
                    data-testid={`app-managed-${item.id}`}
                  >
                    <span
                      className="app-community__icon"
                      style={{ background: item.color || "var(--lime)" }}
                      aria-hidden="true"
                    >
                      {item.icon || "🧩"}
                    </span>
                    <div className="app-community__copy">
                      <strong>{item.name}</strong>
                      <small>
                        {[
                          item.publishedVersion ? `v${item.publishedVersion}` : "",
                          item.author,
                          item.disabled
                            ? t("apps.community.disabled")
                            : item.pendingVersion
                              ? t("apps.community.pendingVersion", {
                                  version: item.pendingVersion,
                                })
                              : t("apps.community.approvedLabel"),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </div>
                    <div className="app-community__actions">
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={Boolean(busy)}
                        onClick={() =>
                          void runModeration(
                            `toggle:${item.id}`,
                            () =>
                              setCommunityAppDisabled(item.id, !item.disabled),
                            item.disabled
                              ? "apps.community.enabled"
                              : "apps.community.disabledDone",
                          )
                        }
                        data-testid={`app-toggle-${item.id}`}
                      >
                        {item.disabled
                          ? t("apps.community.enable")
                          : t("apps.community.disable")}
                      </button>
                      <button
                        type="button"
                        className="secondary-button app-community__danger"
                        disabled={Boolean(busy)}
                        onClick={() =>
                          void runModeration(
                            `delete:${item.id}`,
                            () => removeCommunityApp(item.id),
                            "apps.community.removed",
                          )
                        }
                        data-testid={`app-delete-${item.id}`}
                      >
                        {t("apps.community.delete")}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <p className="app-center__footnote">
          {t("apps.center.sandboxNote")}
        </p>
      </div>
    </Modal>
  );
}
