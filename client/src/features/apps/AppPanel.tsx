import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";
import { i18n } from "@/i18n";
import {
  fetchAppReviews,
  reportApp,
  submitAppReview,
  type AppReviewsResponse,
} from "@/lib/apps/client";
import { leaveApp, saveAppSnapshot, sendAppMessage } from "@/lib/runtime";
import {
  AppMediaLayer,
  type AppMediaCommand,
  type AppMediaLayerHandle,
} from "./AppMediaLayer";
import {
  answerStorageRequest,
  type AppStorageRequest,
} from "./userStorage";
import { useApps } from "@/stores/apps";
import { useCall } from "@/stores/call";
import type { AppSession } from "@/types/signaling";
import {
  appEntryUrl,
  appTitle,
  findCatalogApp,
  type AppCatalogEntry,
} from "./catalog";
import "./apps.css";

function jsonKey(value: unknown): string {
  try {
    return JSON.stringify(value) ?? "null";
  } catch {
    return "";
  }
}

function currentContext(locale: string) {
  const apps = useApps.getState();
  const call = useCall.getState();
  const current =
    apps.sessions.find((item) => item.id === apps.joinedId) ?? null;
  if (!current) return null;
  const me = current.participants.find((person) => person.id === call.myId);
  return {
    appId: current.appId,
    sessionId: current.id,
    you: { id: call.myId ?? "", name: me?.name ?? call.name ?? "" },
    isHost: current.hostId === call.myId,
    hostId: current.hostId,
    hostName: current.hostName,
    participants: current.participants,
    room: call.room
      ? { code: call.room.code, name: call.room.roomName }
      : null,
    locale,
  };
}

function flushEvents(port: MessagePort, lastSeq: { current: number }) {
  for (const event of useApps.getState().events) {
    if (event.seq <= lastSeq.current) continue;
    port.postMessage({
      type: "vertice-app:event",
      from: event.from,
      data: event.data,
    });
    lastSeq.current = event.seq;
  }
}

function AppPanelInner({
  session,
  app,
  detached = false,
}: {
  session: AppSession;
  app: AppCatalogEntry;
  detached?: boolean;
}) {
  const { t } = useTranslation();
  const detachApp = useApps((state) => state.detachApp);
  const attachApp = useApps((state) => state.attachApp);
  const snapshot = useApps((state) => state.snapshot);
  const events = useApps((state) => state.events);
  const panelRef = useRef<HTMLElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const mediaRef = useRef<AppMediaLayerHandle>(null);
  const portRef = useRef<MessagePort | null>(null);
  const lastContextKey = useRef<string | null>(null);
  const lastSnapshotKey = useRef<string | null>(null);
  const lastEventSeq = useRef(0);
  const [ready, setReady] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [feedbackDialog, setFeedbackDialog] = useState<"rate" | "report" | null>(
    null,
  );
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [reportReason, setReportReason] = useState("");
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const [reviewsData, setReviewsData] = useState<AppReviewsResponse | null>(
    null,
  );
  const callMode = useCall((state) => state.mode);
  const profile = useCall((state) => state.profile);
  const needsAccount = callMode === "server" && !profile?.id;
  const localFeedback =
    app.source !== "official-server" && app.source !== "official-community";
  const supportsMedia = Boolean(app.permissions?.includes("media.youtube"));

  useEffect(() => {
    const doc = panelRef.current?.ownerDocument ?? document;
    const sync = () =>
      setFullscreen(Boolean(doc.fullscreenElement?.contains(panelRef.current)));
    doc.addEventListener("fullscreenchange", sync);
    sync();
    return () => doc.removeEventListener("fullscreenchange", sync);
  }, []);

  useEffect(() => {
    const ownerWindow =
      (iframeRef.current?.ownerDocument?.defaultView ?? window) as Window & {
        __verticePostTo?: (
          target: Window,
          message: unknown,
          transfer?: Transferable[],
        ) => boolean;
      };
    const onWindowMessage = (event: MessageEvent) => {
      const source = event.source;
      if (!source || source !== iframeRef.current?.contentWindow) return;
      const payload = event.data as { type?: unknown } | null;
      if (!payload || payload.type !== "vertice-app:ready") return;
      if (portRef.current) return;
      const channel = new MessageChannel();
      portRef.current = channel.port1;
      channel.port1.onmessage = (message) => {
        const data = message.data as {
          type?: unknown;
          data?: unknown;
          command?: unknown;
        } | null;
        if (!data || typeof data.type !== "string") return;
        if (data.type === "vertice-app:send") {
          sendAppMessage(data.data);
          return;
        }
        if (data.type === "vertice-app:snapshot") {
          const state = useApps.getState();
          const call = useCall.getState();
          const current =
            state.sessions.find((item) => item.id === state.joinedId) ?? null;
          if (!current || current.hostId !== call.myId) return;
          const key = jsonKey(data.data);
          if (saveAppSnapshot(data.data)) lastSnapshotKey.current = key;
          return;
        }
        if (data.type === "vertice-app:storage") {
          const port = channel.port1;
          void answerStorageRequest(
            app.id,
            data as unknown as AppStorageRequest,
          ).then((result) => {
            if (portRef.current !== port) return;
            try {
              port.postMessage(result);
            } catch {
              /* port closed */
            }
          });
          return;
        }
        if (data.type === "vertice-app:media") {
          if (!supportsMedia) return;
          if (data.command && typeof data.command === "object")
            mediaRef.current?.command(data.command as AppMediaCommand);
          return;
        }
      };
      channel.port1.start();
      const state = useApps.getState();
      const context = currentContext(i18n.resolvedLanguage ?? "pt");
      if (!context) return;
      const initialSnapshot = state.snapshot ?? null;
      lastContextKey.current = jsonKey(context);
      lastSnapshotKey.current = jsonKey(initialSnapshot);
      lastEventSeq.current = 0;
      const init = {
        type: "vertice-app:init",
        context,
        snapshot: initialSnapshot,
      };
      if (typeof ownerWindow.__verticePostTo === "function") {
        ownerWindow.__verticePostTo(source, init, [channel.port2]);
      } else {
        source.postMessage(init, "*", [channel.port2]);
      }
      flushEvents(channel.port1, lastEventSeq);
      setReady(true);
    };
    ownerWindow.addEventListener("message", onWindowMessage);
    return () => {
      ownerWindow.removeEventListener("message", onWindowMessage);
      portRef.current?.close();
      portRef.current = null;
    };
  }, []);

  useEffect(() => {
    const port = portRef.current;
    if (!port || !ready) return;
    const context = currentContext(i18n.resolvedLanguage ?? "pt");
    if (!context) return;
    const key = jsonKey(context);
    if (key === lastContextKey.current) return;
    lastContextKey.current = key;
    port.postMessage({
      type: "vertice-app:context",
      context,
      snapshot: useApps.getState().snapshot ?? null,
    });
  }, [session, ready, i18n.resolvedLanguage]);

  useEffect(() => {
    const port = portRef.current;
    if (!port || !ready) return;
    const key = jsonKey(snapshot);
    if (key === lastSnapshotKey.current) return;
    lastSnapshotKey.current = key;
    port.postMessage({
      type: "vertice-app:snapshot",
      snapshot: snapshot ?? null,
    });
  }, [snapshot, ready]);

  useEffect(() => {
    const port = portRef.current;
    if (!port || !ready) return;
    flushEvents(port, lastEventSeq);
  }, [events, ready]);

  const exit = useCallback(() => leaveApp(session.id), [session.id]);

  const openRate = () => {
    setFeedbackDialog("rate");
    setFeedbackError(null);
    setFeedbackSuccess(null);
    setReviewsData(null);
    setRating(0);
    setComment("");
    void fetchAppReviews(app.id)
      .then((data) => {
        setReviewsData(data);
        if (data.myReview) {
          setRating(data.myReview.rating);
          setComment(data.myReview.comment ?? "");
        }
      })
      .catch((error) => {
        setFeedbackError(
          error instanceof Error ? error.message : t("apps.feedback.error"),
        );
      });
  };

  const openReport = () => {
    setFeedbackDialog("report");
    setFeedbackError(null);
    setFeedbackSuccess(null);
    setReportReason("");
  };

  const closeFeedback = () => {
    if (feedbackBusy) return;
    setFeedbackDialog(null);
  };

  const saveReview = async () => {
    if (needsAccount || feedbackBusy || rating < 1) return;
    setFeedbackBusy(true);
    setFeedbackError(null);
    setFeedbackSuccess(null);
    try {
      const result = await submitAppReview(app.id, { rating, comment });
      setReviewsData(result);
      setFeedbackSuccess(t("apps.feedback.reviewSaved"));
    } catch (error) {
      setFeedbackError(
        error instanceof Error ? error.message : t("apps.feedback.error"),
      );
    } finally {
      setFeedbackBusy(false);
    }
  };

  const sendReport = async () => {
    if (needsAccount || feedbackBusy || reportReason.trim().length < 2) return;
    setFeedbackBusy(true);
    setFeedbackError(null);
    setFeedbackSuccess(null);
    try {
      const result = await reportApp(app.id, reportReason.trim());
      setReportReason("");
      setFeedbackSuccess(
        result.updated
          ? t("apps.feedback.reportUpdated")
          : t("apps.feedback.reportSaved"),
      );
    } catch (error) {
      setFeedbackError(
        error instanceof Error ? error.message : t("apps.feedback.error"),
      );
    } finally {
      setFeedbackBusy(false);
    }
  };

  const toggleFullscreen = useCallback(async () => {
    const panel = panelRef.current;
    const doc = panel?.ownerDocument ?? document;
    try {
      if (doc.fullscreenElement) {
        await doc.exitFullscreen();
        return;
      }
      // Goes fullscreen with the call dock, like the voice stage does.
      const target =
        panel?.closest<HTMLElement>(".main-content") ?? panel;
      if (!target?.requestFullscreen) return;
      await target.requestFullscreen();
    } catch (failure) {
      console.warn("Fullscreen refused:", failure);
    }
  }, []);

  return (
    <>
    <section ref={panelRef} className="app-panel" data-testid="app-panel">
      <header className="app-panel__head">
        <div className="app-panel__identity">
          <span
            className="app-panel__icon"
            style={{ background: app.accent }}
            aria-hidden="true"
          >
            {app.icon}
          </span>
          <div className="app-panel__titles">
            <span className="eyebrow">{t("apps.panel.eyebrow")}</span>
            <div className="app-panel__title-row">
              <strong>{appTitle(app, t)}</strong>
              <button
                type="button"
                className="icon-button app-panel__detach"
                onClick={() => (detached ? attachApp() : detachApp())}
                aria-label={
                  detached ? t("apps.panel.attach") : t("apps.panel.detach")
                }
                title={
                  detached ? t("apps.panel.attach") : t("apps.panel.detach")
                }
                data-testid={detached ? "app-attach" : "app-detach"}
              >
                <Icon name={detached ? "collapse" : "pop-out"} size={14} />
              </button>
            </div>
            <small>
              {t("apps.panel.host", {
                name: session.hostName || t("apps.panel.unknownHost"),
              })}
              {" · "}
              {t("apps.panel.participants", {
                count: session.participants.length,
              })}
            </small>
          </div>
        </div>
        <div className="app-panel__actions">
          <span
            className="app-panel__names"
            title={session.participants.map((person) => person.name).join(", ")}
          >
            {session.participants.map((person) => person.name).join(" · ")}
          </span>
          <button
            type="button"
            className="icon-button app-panel__action app-panel__fullscreen"
            onClick={() => void toggleFullscreen()}
            aria-pressed={fullscreen}
            aria-label={
              fullscreen
                ? t("apps.panel.exitFullscreen")
                : t("apps.panel.fullscreen")
            }
            title={
              fullscreen
                ? t("apps.panel.exitFullscreen")
                : t("apps.panel.fullscreen")
            }
            data-testid="app-fullscreen"
          >
            <Icon name={fullscreen ? "collapse" : "expand"} size={15} />
          </button>
          {localFeedback && (
            <>
              <button
                type="button"
                className="icon-button app-panel__action app-panel__rate"
                onClick={openRate}
                aria-label={t("apps.panel.rate")}
                title={t("apps.panel.rate")}
                data-testid="app-rate-button"
              >
                <Icon name="star" size={15} />
              </button>
              <button
                type="button"
                className="icon-button app-panel__action app-panel__report"
                onClick={openReport}
                aria-label={t("apps.panel.report")}
                title={t("apps.panel.report")}
                data-testid="app-report-button"
              >
                <Icon name="megaphone" size={15} />
              </button>
            </>
          )}
          <button
            type="button"
            className="icon-button app-panel__action app-panel__exit"
            onClick={exit}
            aria-label={t("apps.panel.back")}
            title={t("apps.panel.back")}
            data-testid="app-leave"
          >
            <Icon name="leave" size={15} />
          </button>
        </div>
      </header>
      <div className="app-panel__stage">
        {!ready && (
          <div className="app-panel__loading" data-testid="app-loading">
            {t("apps.panel.connecting")}
          </div>
        )}
        <iframe
          ref={iframeRef}
          className="app-panel__frame"
          title={appTitle(app, t)}
          src={appEntryUrl(app)}
          sandbox="allow-scripts allow-pointer-lock"
          referrerPolicy="no-referrer"
          allow="camera 'none'; microphone 'none'; geolocation 'none'; display-capture 'none'; clipboard-read 'none'; clipboard-write 'none'"
          data-testid="app-frame"
        />
        {supportsMedia && (
          <AppMediaLayer
            ref={mediaRef}
            iframeRef={iframeRef}
            onMessage={(message) => {
              if (!portRef.current) return;
              try {
                portRef.current.postMessage(message);
              } catch {
                /* port closed */
              }
            }}
          />
        )}
      </div>
    </section>
    {localFeedback && (
      <>
        <Modal
          open={feedbackDialog === "rate"}
          onClose={closeFeedback}
          title={t("apps.feedback.rateTitle", { app: appTitle(app, t) })}
          eyebrow={t("apps.feedback.rateEyebrow")}
          description={t("apps.feedback.rateDescription")}
          className="app-feedback"
          testId="app-rate-modal"
        >
          {needsAccount ? (
            <p className="app-feedback__notice" data-testid="app-feedback-needs-account">
              {t("apps.feedback.needsAccount")}
            </p>
          ) : (
            <>
              {reviewsData && reviewsData.rating.count > 0 && (
                <p className="app-feedback__average" data-testid="app-rating-average">
                  {t("apps.feedback.currentAverage", {
                    average: reviewsData.rating.average.toFixed(1),
                    count: reviewsData.rating.count,
                  })}
                </p>
              )}
              <div
                className="app-feedback__stars"
                role="group"
                aria-label={t("apps.feedback.starsLabel")}
              >
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`app-feedback__star${value <= rating ? " is-active" : ""}`}
                    aria-label={t("apps.feedback.starAria", { count: value })}
                    aria-pressed={rating === value}
                    onClick={() => setRating(value)}
                    data-testid={`app-rate-star-${value}`}
                  >
                    {value <= rating ? "★" : "☆"}
                  </button>
                ))}
              </div>
              <label className="app-feedback__label" htmlFor="app-rate-comment">
                {t("apps.feedback.commentLabel")}
              </label>
              <textarea
                id="app-rate-comment"
                className="app-feedback__textarea"
                rows={4}
                maxLength={500}
                placeholder={t("apps.feedback.commentPlaceholder")}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                data-testid="app-rate-comment"
              />
            </>
          )}
          {feedbackError && (
            <p className="app-feedback__error" role="alert" data-testid="app-feedback-error">
              {feedbackError}
            </p>
          )}
          {feedbackSuccess && (
            <p className="app-feedback__success" role="status" data-testid="app-feedback-success">
              {feedbackSuccess}
            </p>
          )}
          <div className="app-feedback__actions">
            <button
              type="button"
              className="secondary-button"
              disabled={feedbackBusy}
              onClick={closeFeedback}
            >
              {t("common.close")}
            </button>
            {!needsAccount && (
              <button
                type="button"
                className="primary-button"
                disabled={feedbackBusy || rating < 1}
                onClick={() => void saveReview()}
                data-testid="app-rate-submit"
              >
                {feedbackBusy
                  ? t("apps.feedback.saving")
                  : t("apps.feedback.submitReview")}
              </button>
            )}
          </div>
        </Modal>
        <Modal
          open={feedbackDialog === "report"}
          onClose={closeFeedback}
          title={t("apps.feedback.reportTitle", { app: appTitle(app, t) })}
          eyebrow={t("apps.feedback.reportEyebrow")}
          description={t("apps.feedback.reportDescription")}
          className="app-feedback"
          testId="app-report-modal"
        >
          {needsAccount ? (
            <p className="app-feedback__notice" data-testid="app-feedback-needs-account">
              {t("apps.feedback.needsAccount")}
            </p>
          ) : (
            <>
              <label className="app-feedback__label" htmlFor="app-report-reason">
                {t("apps.feedback.reportLabel")}
              </label>
              <textarea
                id="app-report-reason"
                className="app-feedback__textarea"
                rows={4}
                maxLength={800}
                placeholder={t("apps.feedback.reportPlaceholder")}
                value={reportReason}
                onChange={(event) => setReportReason(event.target.value)}
                data-testid="app-report-reason"
              />
            </>
          )}
          {feedbackError && (
            <p className="app-feedback__error" role="alert" data-testid="app-feedback-error">
              {feedbackError}
            </p>
          )}
          {feedbackSuccess && (
            <p className="app-feedback__success" role="status" data-testid="app-feedback-success">
              {feedbackSuccess}
            </p>
          )}
          <div className="app-feedback__actions">
            <button
              type="button"
              className="secondary-button"
              disabled={feedbackBusy}
              onClick={closeFeedback}
            >
              {t("common.close")}
            </button>
            {!needsAccount && (
              <button
                type="button"
                className="primary-button"
                disabled={feedbackBusy || reportReason.trim().length < 2}
                onClick={() => void sendReport()}
                data-testid="app-report-submit"
              >
                {feedbackBusy
                  ? t("apps.feedback.saving")
                  : t("apps.feedback.submitReport")}
              </button>
            )}
          </div>
        </Modal>
      </>
    )}
    </>
  );
}

export function AppPanel({ detached = false }: { detached?: boolean }) {
  const joinedId = useApps((state) => state.joinedId);
  const session = useApps(
    (state) =>
      state.sessions.find((item) => item.id === state.joinedId) ?? null,
  );
  const catalog = useApps((state) => state.catalog);
  const officialCatalog = useApps((state) => state.officialCatalog);
  if (!joinedId || !session) return null;
  const app = findCatalogApp(session.appId, catalog, officialCatalog);
  if (!app) return null;
  return (
    <AppPanelInner
      key={session.id}
      session={session}
      app={app}
      detached={detached}
    />
  );
}
