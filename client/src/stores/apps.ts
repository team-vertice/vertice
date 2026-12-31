import { create } from "zustand";
import {
  APP_CATALOG,
  buildCatalog,
  buildOfficialCatalog,
  type AppCatalogEntry,
} from "@/features/apps/catalog";
import type { AppCatalogItem, AppSession } from "@/types/signaling";

export interface AppIncomingEvent {
  seq: number;
  from: string;
  data: unknown;
}

const MAX_BUFFERED_EVENTS = 200;

export type OfficialCatalogStatus = "idle" | "loading" | "ready" | "error";

interface AppsState {
  /** Built-ins plus apps approved on this server ("server" and "community"). */
  catalog: AppCatalogEntry[];
  catalogRevision: number;
  /** Official provider catalog: official-server + official-community apps. */
  officialCatalog: AppCatalogEntry[];
  officialRevision: number;
  officialStatus: OfficialCatalogStatus;
  officialError: string | null;
  /** Every active app session in the current room. */
  sessions: AppSession[];
  /** Session the local user is participating in, or null. */
  joinedId: string | null;
  /** The app panel is visible in the room. */
  panelOpen: boolean;
  /** The joined app is open in its own window, leaving the room stage visible. */
  detached: boolean;
  /** Snapshot of the joined session (host updates and host migration). */
  snapshot: unknown;
  events: AppIncomingEvent[];
  storeOpen: boolean;
  /** Sessions whose join banner the local user dismissed. */
  dismissed: string[];
  nextSeq: number;

  setStoreOpen: (open: boolean) => void;
  setServerCatalog: (
    apps: AppCatalogItem[],
    revision?: number,
    hiddenBuiltins?: string[],
  ) => void;
  setOfficialCatalog: (
    server: AppCatalogItem[],
    community: AppCatalogItem[],
    revision?: number,
  ) => void;
  setOfficialStatus: (status: OfficialCatalogStatus, error?: string | null) => void;
  setSessions: (sessions: AppSession[]) => void;
  joinedSession: (session: AppSession, snapshot: unknown) => void;
  leaveLocal: () => void;
  setPanelOpen: (open: boolean) => void;
  detachApp: () => void;
  attachApp: () => void;
  dismissInvite: (sessionId: string) => void;
  receiveEvent: (sessionId: string, from: string, data: unknown) => void;
  setSnapshot: (sessionId: string, snapshot: unknown) => void;
  reset: () => void;
}

export const useApps = create<AppsState>((set) => ({
  catalog: APP_CATALOG,
  catalogRevision: 0,
  officialCatalog: [],
  officialRevision: 0,
  officialStatus: "idle",
  officialError: null,
  sessions: [],
  joinedId: null,
  panelOpen: false,
  detached: false,
  snapshot: null,
  events: [],
  storeOpen: false,
  dismissed: [],
  nextSeq: 0,

  setStoreOpen: (storeOpen) => set({ storeOpen }),

  setServerCatalog: (apps, revision, hiddenBuiltins = []) =>
    set({
      catalog: buildCatalog(
        Array.isArray(apps) ? apps : [],
        Array.isArray(hiddenBuiltins) ? hiddenBuiltins : [],
      ),
      catalogRevision: Number(revision) || 0,
    }),

  setOfficialCatalog: (server, community, revision) =>
    set({
      officialCatalog: buildOfficialCatalog(
        Array.isArray(server) ? server : [],
        Array.isArray(community) ? community : [],
      ),
      officialRevision: Number(revision) || 0,
      officialStatus: "ready",
      officialError: null,
    }),

  setOfficialStatus: (officialStatus, officialError = null) =>
    set({ officialStatus, officialError }),

  setSessions: (raw) =>
    set((state) => {
      const sessions = Array.isArray(raw) ? raw : [];
      const stillThere = state.joinedId
        ? sessions.some((item) => item.id === state.joinedId)
        : false;
      const activeIds = new Set(sessions.map((item) => item.id));
      const dismissed = state.dismissed.filter((id) => activeIds.has(id));
      if (stillThere) {
        return { sessions, dismissed };
      }
      return {
        sessions,
        joinedId: null,
        panelOpen: false,
        detached: false,
        snapshot: null,
        events: [],
        nextSeq: 0,
        dismissed,
      };
    }),

  joinedSession: (session, snapshot) =>
    set((state) => {
      const sessions = state.sessions.some((item) => item.id === session.id)
        ? state.sessions.map((item) => (item.id === session.id ? session : item))
        : [...state.sessions, session];
      return {
        sessions,
        joinedId: session.id,
        panelOpen: true,
        detached: false,
        snapshot,
        events: [],
        nextSeq: 0,
        dismissed: state.dismissed.filter((id) => id !== session.id),
      };
    }),

  leaveLocal: () =>
    set((state) => ({
      joinedId: null,
      panelOpen: false,
      detached: false,
      snapshot: null,
      events: [],
      nextSeq: 0,
      dismissed:
        state.joinedId && !state.dismissed.includes(state.joinedId)
          ? [...state.dismissed, state.joinedId]
          : state.dismissed,
    })),

  setPanelOpen: (panelOpen) =>
    set((state) => ({ panelOpen: Boolean(panelOpen && state.joinedId) })),

  detachApp: () =>
    set((state) => (state.joinedId ? { detached: true, panelOpen: false } : state)),

  attachApp: () =>
    set((state) => (state.detached ? { detached: false, panelOpen: true } : state)),

  dismissInvite: (sessionId) =>
    set((state) => ({
      dismissed: state.dismissed.includes(sessionId)
        ? state.dismissed
        : [...state.dismissed, sessionId],
    })),

  receiveEvent: (sessionId, from, data) =>
    set((state) => {
      if (!state.joinedId || state.joinedId !== sessionId) return state;
      const seq = state.nextSeq + 1;
      const events = [...state.events, { seq, from, data }].slice(
        -MAX_BUFFERED_EVENTS,
      );
      return { events, nextSeq: seq };
    }),

  setSnapshot: (sessionId, snapshot) =>
    set((state) => {
      if (state.joinedId !== sessionId) return state;
      return { snapshot };
    }),

  reset: () =>
    set({
      sessions: [],
      joinedId: null,
      panelOpen: false,
      detached: false,
      snapshot: null,
      events: [],
      storeOpen: false,
      dismissed: [],
      nextSeq: 0,
    }),
}));
