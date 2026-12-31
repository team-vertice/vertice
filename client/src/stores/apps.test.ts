import { beforeEach, describe, expect, it } from "vitest";
import { useApps } from "./apps";
import type { AppSession } from "@/types/signaling";

const quiz: AppSession = {
  id: "q1",
  appId: "quiz",
  hostId: "ana",
  hostName: "Ana",
  participants: [{ id: "ana", name: "Ana" }],
};

const ticTacToe: AppSession = {
  id: "t1",
  appId: "tictactoe",
  hostId: "bia",
  hostName: "Bia",
  participants: [{ id: "bia", name: "Bia" }],
};

describe("apps store", () => {
  beforeEach(() => useApps.getState().reset());

  it("keeps all active sessions of the room without joining any", () => {
    useApps.getState().setSessions([quiz, ticTacToe]);
    expect(useApps.getState().sessions).toEqual([quiz, ticTacToe]);
    expect(useApps.getState().joinedId).toBeNull();
    expect(useApps.getState().panelOpen).toBe(false);
  });

  it("joining opens the panel, adds the session and clears its invite dismissal", () => {
    useApps.getState().dismissInvite("q1");
    useApps.getState().joinedSession(quiz, { phase: "ready" });
    const state = useApps.getState();
    expect(state.joinedId).toBe("q1");
    expect(state.panelOpen).toBe(true);
    expect(state.sessions).toContainEqual(quiz);
    expect(state.snapshot).toEqual({ phase: "ready" });
    expect(state.events).toEqual([]);
    expect(state.dismissed).not.toContain("q1");
  });

  it("switching games keeps both sessions and replaces the joined one", () => {
    useApps.getState().setSessions([quiz, ticTacToe]);
    useApps.getState().joinedSession(quiz, null);
    useApps.getState().joinedSession(ticTacToe, { board: [] });
    const state = useApps.getState();
    expect(state.sessions).toHaveLength(2);
    expect(state.joinedId).toBe("t1");
    expect(state.snapshot).toEqual({ board: [] });
  });

  it("updating the session list keeps the join while the session exists", () => {
    useApps.getState().setSessions([quiz, ticTacToe]);
    useApps.getState().joinedSession(quiz, { phase: "question" });
    const updated = {
      ...quiz,
      participants: [...quiz.participants, { id: "bia", name: "Bia" }],
    };
    useApps.getState().setSessions([updated, ticTacToe]);
    expect(useApps.getState().joinedId).toBe("q1");
    expect(useApps.getState().sessions[0]?.participants).toHaveLength(2);

    // The joined session ended: the panel closes but other games remain.
    useApps.getState().setSessions([ticTacToe]);
    const state = useApps.getState();
    expect(state.sessions).toEqual([ticTacToe]);
    expect(state.joinedId).toBeNull();
    expect(state.panelOpen).toBe(false);
    expect(state.snapshot).toBeNull();
    expect(state.events).toEqual([]);
  });

  it("detaches the joined app to another window and attaches it back", () => {
    useApps.getState().detachApp();
    expect(useApps.getState().detached).toBe(false);

    useApps.getState().joinedSession(quiz, null);
    useApps.getState().detachApp();
    expect(useApps.getState()).toMatchObject({
      detached: true,
      panelOpen: false,
      joinedId: "q1",
    });

    useApps.getState().attachApp();
    expect(useApps.getState()).toMatchObject({
      detached: false,
      panelOpen: true,
      joinedId: "q1",
    });

    useApps.getState().detachApp();
    useApps.getState().setSessions([ticTacToe]);
    expect(useApps.getState()).toMatchObject({
      joinedId: null,
      detached: false,
    });
  });

  it("rejoining or leaving clears the detached state", () => {
    useApps.getState().setSessions([quiz, ticTacToe]);
    useApps.getState().joinedSession(quiz, null);
    useApps.getState().detachApp();
    useApps.getState().joinedSession(ticTacToe, null);
    expect(useApps.getState().detached).toBe(false);

    useApps.getState().detachApp();
    useApps.getState().leaveLocal();
    expect(useApps.getState().detached).toBe(false);
  });

  it("leaving locally keeps the session in the room and dismisses its invite", () => {
    useApps.getState().setSessions([quiz, ticTacToe]);
    useApps.getState().joinedSession(quiz, null);
    useApps.getState().leaveLocal();
    const state = useApps.getState();
    expect(state.joinedId).toBeNull();
    expect(state.panelOpen).toBe(false);
    expect(state.sessions).toHaveLength(2);
    expect(state.dismissed).toContain("q1");
  });

  it("buffers events only from the joined session and caps the buffer", () => {
    useApps.getState().setSessions([quiz, ticTacToe]);
    useApps.getState().receiveEvent("q1", "ana", { before: true });
    expect(useApps.getState().events).toEqual([]);

    useApps.getState().joinedSession(quiz, null);
    useApps.getState().receiveEvent("t1", "bia", { ignored: true });
    expect(useApps.getState().events).toEqual([]);

    for (let i = 0; i < 205; i += 1) {
      useApps.getState().receiveEvent("q1", "bia", { i });
    }
    const events = useApps.getState().events;
    expect(events).toHaveLength(200);
    expect(events[0]?.data).toEqual({ i: 5 });
    expect(events.at(-1)?.seq).toBe(205);
  });

  it("only accepts snapshots for the joined session", () => {
    useApps.getState().joinedSession(quiz, { phase: "ready" });
    useApps.getState().setSnapshot("t1", { ignored: true });
    expect(useApps.getState().snapshot).toEqual({ phase: "ready" });
    useApps.getState().setSnapshot("q1", { phase: "question" });
    expect(useApps.getState().snapshot).toEqual({ phase: "question" });
  });

  it("dismisses invites per session and forgets ended sessions", () => {
    useApps.getState().setSessions([quiz, ticTacToe]);
    useApps.getState().dismissInvite("q1");
    useApps.getState().dismissInvite("t1");
    expect(useApps.getState().dismissed).toEqual(["q1", "t1"]);
    useApps.getState().setSessions([ticTacToe]);
    expect(useApps.getState().dismissed).toEqual(["t1"]);
  });

  it("merges the server community catalog with the built-ins and keeps it on reset", () => {
    useApps.getState().setServerCatalog(
      [
        {
          id: "quiz",
          name: "Builtin from server",
          version: "1.0.0",
          entry: "apps/quiz/index.html",
          minPlayers: 1,
          maxPlayers: 12,
          source: "builtin",
        },
        {
          id: "trivia",
          name: "Trivia Comunidade",
          description: "Perguntas",
          version: "1.2.0",
          entry: "/community-apps/trivia/token/index.html",
          icon: "🎯",
          color: "#f0c674",
          minPlayers: 1,
          maxPlayers: 8,
          source: "community",
          author: "Marina",
        },
      ],
      7,
    );
    const state = useApps.getState();
    expect(state.catalogRevision).toBe(7);
    expect(state.catalog.map((app) => app.id)).toEqual([
      "quiz",
      "tictactoe",
      "ourtuber",
      "trivia",
    ]);
    const community = state.catalog.find((app) => app.id === "trivia");
    expect(community).toMatchObject({
      source: "community",
      accent: "#f0c674",
      author: "Marina",
      description: "Perguntas",
    });
    useApps.getState().reset();
    expect(useApps.getState().catalog.some((app) => app.id === "trivia")).toBe(
      true,
    );
  });

  it("reset clears everything including the modal", () => {
    useApps.getState().setSessions([quiz, ticTacToe]);
    useApps.getState().joinedSession(quiz, {});
    useApps.getState().setStoreOpen(true);
    useApps.getState().reset();
    expect(useApps.getState()).toMatchObject({
      sessions: [],
      joinedId: null,
      panelOpen: false,
      snapshot: null,
      events: [],
      storeOpen: false,
      dismissed: [],
    });
  });
});
