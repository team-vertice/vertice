import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { endApp, joinApp, startApp } from "@/lib/runtime";
import {
  approveCommunityApp,
  fetchAppCatalog,
  fetchAppSubmissions,
  fetchRecentApps,
  rejectCommunityApp,
  removeCommunityApp,
  setCommunityAppDisabled,
  uploadCommunityApp,
  type AppSubmissions,
  type ManagedCommunityApp,
} from "@/lib/apps/client";
import { loadOfficialApps } from "@/lib/apps/official";
import { isOfficialServer } from "@/lib/server-identity";
import { useApps } from "@/stores/apps";
import { useCall } from "@/stores/call";
import {
  appDescription,
  appPlayers,
  appTitle,
  buildRecentCatalog,
  findCatalogApp,
  type AppCatalogEntry,
} from "./catalog";
import "./apps.css";

interface Props {
  open: boolean;
  onClose: () => void;
}

type AppTab = "recent" | "server" | "community" | "official";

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

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function badgeKey(app: AppCatalogEntry): string {
  switch (app.source) {
    case "builtin":
      return "apps.center.sandboxBadge";
    case "server":
      return "apps.center.serverBadge";
    case "community":
      return "apps.center.communityBadge";
    case "official-server":
      return "apps.center.officialServerBadge";
    case "official-community":
      return "apps.center.officialCommunityBadge";
    default:
      return "apps.center.sandboxBadge";
  }
}

export function AppCenter({ open, onClose }: Props) {
  const { t } = useTranslation();
  const room = useCall((state) => state.room);
  const myId = useCall((state) => state.myId);
  const profile = useCall((state) => state.profile);
  const callMode = useCall((state) => state.mode);
  const localMode = callMode === "local";
  const summary = useCall((state) =>
    state.rooms.find((item) => item.code === state.room?.code),
  );
  const catalog = useApps((state) => state.catalog);
  const officialCatalog = useApps((state) => state.officialCatalog);
  const officialStatus = useApps((state) => state.officialStatus);
  const officialError = useApps((state) => state.officialError);
  const sessions = useApps((state) => state.sessions);
  const joinedId = useApps((state) => state.joinedId);
  const canUseApps = (summary ?? room)?.canUseApps !== false;
  const canSubmit = localMode && Boolean(profile && (profile.id || profile.owner));

  const [tab, setTab] = useState<AppTab>("server");
  const [recentApps, setRecentApps] = useState<AppCatalogEntry[]>([]);
  const [query, setQuery] = useState("");
  const [minStars, setMinStars] = useState("0");
  const [officialServer, setOfficialServer] = useState(false);
  const [submissions, setSubmissions] = useState<AppSubmissions | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const tabTouched = useRef(false);
  const translate = t as unknown as (key: string) => string;
  const errorText = useErrorText(t);

  const tabs = useMemo<{ id: AppTab; labelKey: string }[]>(() => {
    const recent: { id: AppTab; labelKey: string }[] =
      recentApps.length > 0
        ? [{ id: "recent", labelKey: "apps.tabs.recent" }]
        : [];
    if (localMode) {
      return [
        ...recent,
        { id: "server", labelKey: "apps.tabs.server" },
        { id: "official", labelKey: "apps.tabs.official" },
      ];
    }
    const list: { id: AppTab; labelKey: string }[] = [
      ...recent,
      { id: "server", labelKey: "apps.tabs.server" },
      { id: "community", labelKey: "apps.tabs.community" },
    ];
    if (!officialServer)
      list.push({ id: "official", labelKey: "apps.tabs.official" });
    return list;
  }, [localMode, officialServer, recentApps.length]);

  useEffect(() => {
    if (!tabs.some((item) => item.id === tab)) setTab("server");
  }, [tabs, tab]);

  useEffect(() => {
    if (!open) return;
    tabTouched.current = false;
    setQuery("");
    setMinStars("0");
    let alive = true;
    void fetchRecentApps()
      .then((data) => {
        if (!alive) return;
        const list = buildRecentCatalog(data.apps);
        setRecentApps(list);
        if (list.length > 0 && !tabTouched.current) setTab("recent");
      })
      .catch(() => {
        if (alive) setRecentApps([]);
      });
    return () => {
      alive = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open || localMode) {
      setOfficialServer(false);
      return;
    }
    let alive = true;
    void isOfficialServer()
      .then((value) => {
        if (alive) setOfficialServer(value);
      })
      .catch(() => {
        if (alive) setOfficialServer(false);
      });
    return () => {
      alive = false;
    };
  }, [open, localMode]);

  const refreshCatalog = useCallback(async () => {
    try {
      const data = await fetchAppCatalog();
      useApps
        .getState()
        .setServerCatalog(data.apps, data.revision, data.hidden ?? []);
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
        if (alive)
          useApps
            .getState()
            .setServerCatalog(data.apps, data.revision, data.hidden ?? []);
      })
      .catch(() => undefined);
    void loadOfficialApps();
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
    if (joinedId === sessionId) {
      const apps = useApps.getState();
      apps.setPanelOpen(true);
      if (apps.detached) apps.attachApp();
    } else {
      joinApp(sessionId);
    }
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

  const renderCard = (app: AppCatalogEntry) => {
    const activeCount = sessions.filter((item) => item.appId === app.id).length;
    const disabled = !room || !canUseApps;
    const meta = [
      appPlayers(app, t),
      app.author ? t("apps.center.by", { name: app.author }) : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const ratingCount = Number(app.rating?.count || 0);
    const ratingAverage = Number(app.rating?.average || 0);
    return (
      <article
        key={`${app.source}:${app.id}`}
        className={`app-card${activeCount > 0 ? " is-active" : ""}${
          app.source === "community" || app.source === "official-community"
            ? " is-community"
            : ""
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
              {translate(badgeKey(app))}
            </span>
            <h3>{appTitle(app, t)}</h3>
          </div>
        </div>
        <p className="app-card__description">{appDescription(app, t)}</p>
        {ratingCount > 0 && (
          <div
            className="app-card__rating"
            data-testid={`app-rating-${app.id}`}
          >
            <span aria-hidden="true">★</span>
            <strong>{ratingAverage.toFixed(1)}</strong>
            <small>
              {t("apps.center.ratingCount", { count: ratingCount })}
            </small>
          </div>
        )}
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
  };

  const serverApps = localMode
    ? catalog
    : catalog.filter(
        (app) => app.source === "builtin" || app.source === "server",
      );
  const communityApps = catalog.filter((app) => app.source === "community");
  const officialServerApps = officialCatalog.filter(
    (app) => app.source === "official-server",
  );
  const officialCommunityApps = officialCatalog.filter(
    (app) => app.source === "official-community",
  );

  const normalizedQuery = normalizeSearchText(query);
  const ratingFilter = Number(minStars) || 0;
  const hasActiveFilter = normalizedQuery.length > 0 || ratingFilter > 0;
  const matchesFilters = (app: AppCatalogEntry): boolean => {
    if (ratingFilter > 0) {
      const count = Number(app.rating?.count ?? 0);
      const average = Number(app.rating?.average ?? 0);
      if (count <= 0 || average + 0.0001 < ratingFilter) return false;
    }
    if (!normalizedQuery) return true;
    const haystack = normalizeSearchText(
      `${appTitle(app, t)} ${app.name} ${app.id}`,
    );
    return haystack.includes(normalizedQuery);
  };
  const filteredRecentApps = recentApps.filter(matchesFilters);
  const filteredServerApps = serverApps.filter(matchesFilters);
  const filteredCommunityApps = communityApps.filter(matchesFilters);
  const filteredOfficialServerApps =
    officialServerApps.filter(matchesFilters);
  const filteredOfficialCommunityApps =
    officialCommunityApps.filter(matchesFilters);
  const filterEmpty = (
    <p className="app-tab-empty" data-testid="app-filter-empty">
      {t("apps.center.filterEmpty")}
    </p>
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
              const activeApp = findCatalogApp(
                session.appId,
                catalog,
                officialCatalog,
              );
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
                        className="icon-button app-active__end"
                        onClick={() => endApp(session.id)}
                        aria-label={t("apps.center.end")}
                        title={t("apps.center.end")}
                        data-testid={`app-active-end-${session.id}`}
                      >
                        <span aria-hidden="true">✕</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        )}

        <div className="app-tabs" role="tablist" aria-label={t("apps.center.title")}>
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`app-tab${tab === item.id ? " is-active" : ""}`}
              data-testid={`app-tab-${item.id}`}
              onClick={() => {
                tabTouched.current = true;
                setTab(item.id);
              }}
            >
              {translate(item.labelKey)}
            </button>
          ))}
        </div>

        <div className="app-filters" data-testid="app-filters">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("apps.center.searchPlaceholder")}
            aria-label={t("apps.center.searchAria")}
            data-testid="app-filter-search"
          />
          <select
            value={minStars}
            onChange={(event) => setMinStars(event.target.value)}
            aria-label={t("apps.center.starFilterAria")}
            data-testid="app-filter-stars"
          >
            <option value="0">{t("apps.center.starFilterAny")}</option>
            <option value="4.5">{t("apps.center.starFilter45")}</option>
            <option value="4">{t("apps.center.starFilter4")}</option>
            <option value="3">{t("apps.center.starFilter3")}</option>
            <option value="2">{t("apps.center.starFilter2")}</option>
            <option value="1">{t("apps.center.starFilter1")}</option>
          </select>
        </div>

        {tab === "recent" && (
          <div data-testid="app-recent-tab">
            {filteredRecentApps.length > 0 ? (
              <div className="app-grid">
                {filteredRecentApps.map(renderCard)}
              </div>
            ) : recentApps.length > 0 ? (
              filterEmpty
            ) : (
              <p className="app-tab-empty" data-testid="recent-empty">
                {t("apps.center.recentEmpty")}
              </p>
            )}
          </div>
        )}

        {tab === "server" && (
          <>
            {filteredServerApps.length > 0 ? (
              <div className="app-grid">
                {filteredServerApps.map(renderCard)}
              </div>
            ) : (
              hasActiveFilter && filterEmpty
            )}
            {localMode && (canSubmit || submissions) && (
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
                        onChange={(event) =>
                          void upload(event.target.files?.[0])
                        }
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
                  <div
                    className="app-community__list"
                    data-testid="app-pending-list"
                  >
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
                  <div
                    className="app-community__list"
                    data-testid="app-managed-list"
                  >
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
                              item.publishedVersion
                                ? `v${item.publishedVersion}`
                                : "",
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
                                  setCommunityAppDisabled(
                                    item.id,
                                    !item.disabled,
                                  ),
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
          </>
        )}

        {tab === "community" && !localMode && (
          <div data-testid="app-community-tab">
            {communityApps.length > 0 ? (
              filteredCommunityApps.length > 0 ? (
                <div className="app-grid">
                  {filteredCommunityApps.map(renderCard)}
                </div>
              ) : (
                filterEmpty
              )
            ) : (
              <p className="app-tab-empty" data-testid="community-empty">
                {t("apps.center.communityEmpty")}
              </p>
            )}
          </div>
        )}

        {tab === "official" && (
          <div data-testid="app-official-tab">
            {officialStatus === "error" && officialCatalog.length === 0 ? (
              <div className="app-tab-empty">
                <p>{t("apps.center.officialError")}</p>
                {officialError && (
                  <p className="app-tab-detail">{officialError}</p>
                )}
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void loadOfficialApps(true)}
                  data-testid="official-retry"
                >
                  {t("apps.center.officialRetry")}
                </button>
              </div>
            ) : officialStatus === "loading" && officialCatalog.length === 0 ? (
              <p className="app-tab-empty" data-testid="official-loading">
                {t("apps.center.officialLoading")}
              </p>
            ) : hasActiveFilter &&
              officialCatalog.length > 0 &&
              filteredOfficialServerApps.length === 0 &&
              filteredOfficialCommunityApps.length === 0 ? (
              filterEmpty
            ) : (
              <>
                <section
                  className="app-official-section"
                  data-testid="official-server-section"
                >
                  <h3>{t("apps.center.officialServerTitle")}</h3>
                  {filteredOfficialServerApps.length > 0 ? (
                    <div className="app-grid">
                      {filteredOfficialServerApps.map(renderCard)}
                    </div>
                  ) : (
                    <p className="app-tab-empty">
                      {hasActiveFilter && officialServerApps.length > 0
                        ? t("apps.center.filterEmpty")
                        : t("apps.center.officialServerEmpty")}
                    </p>
                  )}
                </section>
                <section
                  className="app-official-section"
                  data-testid="official-community-section"
                >
                  <h3>{t("apps.center.officialCommunityTitle")}</h3>
                  {filteredOfficialCommunityApps.length > 0 ? (
                    <div className="app-grid">
                      {filteredOfficialCommunityApps.map(renderCard)}
                    </div>
                  ) : (
                    <p className="app-tab-empty">
                      {hasActiveFilter && officialCommunityApps.length > 0
                        ? t("apps.center.filterEmpty")
                        : t("apps.center.officialCommunityEmpty")}
                    </p>
                  )}
                </section>
              </>
            )}
          </div>
        )}

      </div>
    </Modal>
  );
}
