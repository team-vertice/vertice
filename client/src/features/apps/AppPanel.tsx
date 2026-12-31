import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/Icon";
import { i18n } from "@/i18n";
import { leaveApp, saveAppSnapshot, sendAppMessage } from "@/lib/runtime";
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
}: {
  session: AppSession;
  app: AppCatalogEntry;
}) {
  const { t } = useTranslation();
  const snapshot = useApps((state) => state.snapshot);
  const events = useApps((state) => state.events);
  const panelRef = useRef<HTMLElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const portRef = useRef<MessagePort | null>(null);
  const lastContextKey = useRef<string | null>(null);
  const lastSnapshotKey = useRef<string | null>(null);
  const lastEventSeq = useRef(0);
  const [ready, setReady] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const doc = panelRef.current?.ownerDocument ?? document;
    const sync = () =>
      setFullscreen(Boolean(doc.fullscreenElement?.contains(panelRef.current)));
    doc.addEventListener("fullscreenchange", sync);
    sync();
    return () => doc.removeEventListener("fullscreenchange", sync);
  }, []);

  useEffect(() => {
    const onWindowMessage = (event: MessageEvent) => {
      const source = event.source;
      if (!source || source !== iframeRef.current?.contentWindow) return;
      const payload = event.data as { type?: unknown } | null;
      if (!payload || payload.type !== "vertice-app:ready") return;
      if (portRef.current) return;
      const channel = new MessageChannel();
      portRef.current = channel.port1;
      channel.port1.onmessage = (message) => {
        const data = message.data as { type?: unknown; data?: unknown } | null;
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
      source.postMessage(
        {
          type: "vertice-app:init",
          context,
          snapshot: initialSnapshot,
        },
        "*",
        [channel.port2],
      );
      flushEvents(channel.port1, lastEventSeq);
      setReady(true);
    };
    window.addEventListener("message", onWindowMessage);
    return () => {
      window.removeEventListener("message", onWindowMessage);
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
            <strong>{appTitle(app, t)}</strong>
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
            className="secondary-button app-panel__fullscreen"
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
            <span>
              {fullscreen
                ? t("apps.panel.exitFullscreen")
                : t("apps.panel.fullscreen")}
            </span>
          </button>
          <button
            type="button"
            className="secondary-button app-panel__exit"
            onClick={exit}
            data-testid="app-leave"
          >
            {t("apps.panel.back")}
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
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          allow="camera 'none'; microphone 'none'; geolocation 'none'; display-capture 'none'; clipboard-read 'none'; clipboard-write 'none'"
          data-testid="app-frame"
        />
      </div>
    </section>
  );
}

export function AppPanel() {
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
  return <AppPanelInner key={session.id} session={session} app={app} />;
}
