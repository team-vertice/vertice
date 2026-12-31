import { beforeEach, describe, expect, it } from "vitest";
import { useApps } from "./apps";
import type { AppSession } from "@/types/signaling";

const session: AppSession = {
  id: "s1",
  appId: "quiz",
  hostId: "ana",
  hostName: "Ana",
  participants: [{ id: "ana", name: "Ana" }],
};

describe("apps store", () => {
  beforeEach(() => useApps.getState().reset());

  it("stores the room session without opening the panel for invitees", () => {
    useApps.getState().setSession(session);
    expect(useApps.getState().session).toEqual(session);
    expect(useApps.getState().joined).toBe(false);
    expect(useApps.getState().panelOpen).toBe(false);
  });

  it("join opens the panel and clears the events from a previous session", () => {
    useApps.getState().receiveEvent("old", { ignored: true });
    useApps.getState().joinedSession(session, { phase: "ready" });
    const state = useApps.getState();
    expect(state.joined).toBe(true);
    expect(state.panelOpen).toBe(true);
    expect(state.snapshot).toEqual({ phase: "ready" });
    expect(state.events).toEqual([]);
  });

  it("updates participants and host without dropping the local join", () => {
    useApps.getState().joinedSession(session, null);
    useApps.getState().setSession({
      ...session,
      hostId: "bia",
      participants: [...session.participants, { id: "bia", name: "Bia" }],
    });
    const state = useApps.getState();
    expect(state.joined).toBe(true);
    expect(state.session?.participants).toHaveLength(2);
    expect(state.session?.hostId).toBe("bia");
  });

  it("buffers events only while joined and caps the buffer", () => {
    useApps.getState().receiveEvent("ana", { before: true });
    expect(useApps.getState().events).toEqual([]);

    useApps.getState().joinedSession(session, null);
    for (let i = 0; i < 205; i += 1) {
      useApps.getState().receiveEvent("bia", { i });
    }
    const events = useApps.getState().events;
    expect(events).toHaveLength(200);
    expect(events[0]?.data).toEqual({ i: 5 });
    expect(events.at(-1)?.seq).toBe(205);
  });

  it("leaving locally dismisses the invite but keeps the session for the room", () => {
    useApps.getState().setSession(session);
    useApps.getState().joinedSession(session, null);
    useApps.getState().leaveLocal();
    const state = useApps.getState();
    expect(state.joined).toBe(false);
    expect(state.panelOpen).toBe(false);
    expect(state.session?.id).toBe("s1");
    expect(state.dismissedSessionId).toBe("s1");
  });

  it("a new session and an ended session clear the previous state", () => {
    useApps.getState().joinedSession(session, {});
    useApps.getState().setSession({ ...session, id: "s2", appId: "tictactoe" });
    expect(useApps.getState().joined).toBe(false);
    expect(useApps.getState().session?.id).toBe("s2");
    expect(useApps.getState().snapshot).toBeNull();

    useApps.getState().setSession(null);
    expect(useApps.getState().session).toBeNull();
    expect(useApps.getState().joined).toBe(false);
    expect(useApps.getState().dismissedSessionId).toBeNull();
  });

  it("reset clears everything including the modal", () => {
    useApps.getState().joinedSession(session, {});
    useApps.getState().setStoreOpen(true);
    useApps.getState().reset();
    expect(useApps.getState()).toMatchObject({
      session: null,
      joined: false,
      panelOpen: false,
      snapshot: null,
      events: [],
      storeOpen: false,
      dismissedSessionId: null,
    });
  });
});
