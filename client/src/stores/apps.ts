import { create } from "zustand";
import type { AppSession } from "@/types/signaling";

export interface AppIncomingEvent {
  seq: number;
  from: string;
  data: unknown;
}

const MAX_BUFFERED_EVENTS = 200;

interface AppsState {
  /** Active visual app of the current room, or null. */
  session: AppSession | null;
  /** The local user joined the session and the iframe is open. */
  joined: boolean;
  panelOpen: boolean;
  snapshot: unknown;
  events: AppIncomingEvent[];
  storeOpen: boolean;
  dismissedSessionId: string | null;
  nextSeq: number;

  setStoreOpen: (open: boolean) => void;
  setSession: (session: AppSession | null) => void;
  joinedSession: (session: AppSession, snapshot: unknown) => void;
  leaveLocal: () => void;
  setPanelOpen: (open: boolean) => void;
  dismissInvite: () => void;
  receiveEvent: (from: string, data: unknown) => void;
  setSnapshot: (snapshot: unknown) => void;
  reset: () => void;
}

export const useApps = create<AppsState>((set) => ({
  session: null,
  joined: false,
  panelOpen: false,
  snapshot: null,
  events: [],
  storeOpen: false,
  dismissedSessionId: null,
  nextSeq: 0,

  setStoreOpen: (storeOpen) => set({ storeOpen }),

  setSession: (session) =>
    set((state) => {
      if (!session) {
        return {
          session: null,
          joined: false,
          panelOpen: false,
          snapshot: null,
          events: [],
          nextSeq: 0,
          dismissedSessionId: null,
        };
      }
      if (state.session?.id === session.id) {
        return { session };
      }
      return {
        session,
        joined: false,
        panelOpen: false,
        snapshot: null,
        events: [],
        nextSeq: 0,
        dismissedSessionId:
          state.dismissedSessionId === session.id
            ? state.dismissedSessionId
            : null,
      };
    }),

  joinedSession: (session, snapshot) =>
    set({
      session,
      joined: true,
      panelOpen: true,
      snapshot,
      events: [],
      nextSeq: 0,
      dismissedSessionId: null,
    }),

  leaveLocal: () =>
    set((state) => ({
      joined: false,
      panelOpen: false,
      snapshot: null,
      events: [],
      nextSeq: 0,
      dismissedSessionId: state.session?.id ?? state.dismissedSessionId,
    })),

  setPanelOpen: (panelOpen) => set({ panelOpen }),

  dismissInvite: () =>
    set((state) => ({ dismissedSessionId: state.session?.id ?? null })),

  receiveEvent: (from, data) =>
    set((state) => {
      if (!state.joined) return state;
      const seq = state.nextSeq + 1;
      const events = [
        ...state.events,
        { seq, from, data },
      ].slice(-MAX_BUFFERED_EVENTS);
      return { events, nextSeq: seq };
    }),

  setSnapshot: (snapshot) => set({ snapshot }),

  reset: () =>
    set({
      session: null,
      joined: false,
      panelOpen: false,
      snapshot: null,
      events: [],
      storeOpen: false,
      dismissedSessionId: null,
      nextSeq: 0,
    }),
}));
