// Visual app sessions: several games per room, per-app isolation, relay,
// snapshots, limits and host migration.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createApps } from "./apps/index.js";
import { APP_LIMITS } from "../shared/apps.js";

function setup(options = {}) {
  const sent = [];
  const broadcasts = [];
  const room = { code: "PATIO", name: "Pátio", tipo: "voz", members: new Map() };
  const makeMember = (id, name) => {
    const socket = { id, name, roomCode: "PATIO" };
    room.members.set(id, { id, name, socket });
    return socket;
  };
  const apps = createApps({
    send: (socket, message) => sent.push({ to: socket.id, message }),
    broadcast: (_room, message) => broadcasts.push(message),
    canUse: options.canUse ?? (() => true),
    canManage: options.canManage ?? (() => false),
    now: options.now,
    ids: options.ids,
  });
  const forSocket = (id) =>
    sent.filter((entry) => entry.to === id).map((entry) => entry.message);
  const lastFor = (id, type) =>
    [...forSocket(id)].reverse().find((message) => message.type === type);
  const lastSessions = () =>
    [...broadcasts].reverse().find((message) => message.type === "app:sessions")
      ?.sessions ?? [];
  return { apps, room, sent, broadcasts, makeMember, forSocket, lastFor, lastSessions };
}

describe("visual app sessions", () => {
  it("starts a built-in app and announces the session list to the room", () => {
    const t = setup();
    const ana = t.makeMember("ana-id", "Ana");
    t.apps.onMessage(ana, { type: "app:start", appId: "quiz" }, t.room);

    const joined = t.lastFor("ana-id", "app:joined");
    assert.equal(joined.session.appId, "quiz");
    assert.equal(joined.you, "ana-id");
    assert.equal(joined.snapshot, null);
    assert.deepEqual(joined.session.participants, [{ id: "ana-id", name: "Ana" }]);
    assert.equal(joined.session.hostId, "ana-id");
    const sessions = t.lastSessions();
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].id, joined.session.id);
  });

  it("allows several sessions of the same app and different apps in the same room", () => {
    const t = setup();
    const ana = t.makeMember("ana", "Ana");
    const bia = t.makeMember("bia", "Bia");
    const caio = t.makeMember("caio", "Caio");
    t.apps.onMessage(ana, { type: "app:start", appId: "quiz" }, t.room);
    const firstQuiz = t.lastFor("ana", "app:joined").session;
    t.apps.onMessage(bia, { type: "app:start", appId: "quiz" }, t.room);
    const secondQuiz = t.lastFor("bia", "app:joined").session;
    assert.equal(secondQuiz.appId, "quiz");
    assert.notEqual(secondQuiz.id, firstQuiz.id);
    assert.equal(secondQuiz.hostId, "bia");
    t.apps.onMessage(caio, { type: "app:start", appId: "tictactoe" }, t.room);
    assert.equal(t.lastFor("caio", "app:joined").session.appId, "tictactoe");
    assert.equal(t.lastFor("caio", "app:error"), undefined);

    const sessions = t.lastSessions();
    assert.equal(sessions.length, 3);
    assert.deepEqual(
      sessions.map((session) => session.appId).sort(),
      ["quiz", "quiz", "tictactoe"],
    );
    const quizSessions = sessions.filter((session) => session.appId === "quiz");
    assert.deepEqual(
      quizSessions.map((session) => session.hostId).sort(),
      ["ana", "bia"],
    );
    assert.ok(quizSessions.every((session) => session.participants.length === 1));
  });

  it("switching games leaves the previous session and migrates its host", () => {
    const t = setup();
    const ana = t.makeMember("ana", "Ana");
    const bia = t.makeMember("bia", "Bia");
    t.apps.onMessage(ana, { type: "app:start", appId: "quiz" }, t.room);
    const quizId = t.lastFor("ana", "app:joined").session.id;
    t.apps.onMessage(bia, { type: "app:join", sessionId: quizId }, t.room);
    t.apps.onMessage(ana, { type: "app:snapshot", sessionId: quizId, data: { q: 1 } }, t.room);

    // Ana starts Tic-Tac-Toe: she leaves Quiz, and Bia becomes its host.
    t.apps.onMessage(ana, { type: "app:start", appId: "tictactoe" }, t.room);
    const ttt = t.lastFor("ana", "app:joined").session;
    assert.equal(ttt.appId, "tictactoe");
    let sessions = t.lastSessions();
    const quiz = sessions.find((session) => session.id === quizId);
    assert.equal(quiz.hostId, "bia");
    assert.deepEqual(quiz.participants.map((person) => person.id), ["bia"]);
    assert.deepEqual(t.lastFor("bia", "app:snapshot").snapshot, { q: 1 });
    assert.equal(sessions.length, 2);

    // Now Bia joins Tic-Tac-Toe: she leaves Quiz, which had only her and ends.
    t.apps.onMessage(bia, { type: "app:join", sessionId: ttt.id }, t.room);
    sessions = t.lastSessions();
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].id, ttt.id);
    assert.deepEqual(
      sessions[0].participants.map((person) => person.id).sort(),
      ["ana", "bia"],
    );
  });

  it("relays events only between participants of the same session", () => {
    const t = setup();
    const ana = t.makeMember("ana", "Ana");
    const bia = t.makeMember("bia", "Bia");
    const caio = t.makeMember("caio", "Caio");
    t.apps.onMessage(ana, { type: "app:start", appId: "quiz" }, t.room);
    const quizId = t.lastFor("ana", "app:joined").session.id;
    t.apps.onMessage(bia, { type: "app:join", sessionId: quizId }, t.room);
    t.apps.onMessage(caio, { type: "app:start", appId: "tictactoe" }, t.room);
    const tttId = t.lastFor("caio", "app:joined").session.id;

    t.apps.onMessage(caio, { type: "app:message", sessionId: quizId, data: { x: 1 } }, t.room);
    assert.equal(t.lastFor("caio", "app:error").code, "notJoined");
    assert.equal(t.lastFor("ana", "app:event"), undefined);

    t.apps.onMessage(ana, { type: "app:message", sessionId: quizId, data: { kind: "state", n: 1 } }, t.room);
    assert.deepEqual(t.lastFor("bia", "app:event"), {
      type: "app:event",
      sessionId: quizId,
      from: "ana",
      data: { kind: "state", n: 1 },
    });
    assert.equal(t.lastFor("caio", "app:event"), undefined);
    assert.equal(t.lastFor("ana", "app:event"), undefined);

    t.apps.onMessage(caio, { type: "app:message", sessionId: tttId, data: { move: 4 } }, t.room);
    assert.deepEqual(t.lastFor("caio", "app:event"), undefined);
    assert.equal(t.lastFor("ana", "app:event"), undefined);
  });

  it("stores one snapshot per session and sends it to late joiners", () => {
    const t = setup();
    const ana = t.makeMember("ana", "Ana");
    const bia = t.makeMember("bia", "Bia");
    const caio = t.makeMember("caio", "Caio");
    t.apps.onMessage(ana, { type: "app:start", appId: "tictactoe" }, t.room);
    const sessionId = t.lastFor("ana", "app:joined").session.id;
    t.apps.onMessage(ana, { type: "app:start", appId: "quiz" }, t.room);
    const quizId = t.lastFor("ana", "app:joined").session.id;
    // Starting Quiz moved Ana out of Tic-Tac-Toe, which had only her and ended.
    assert.equal(t.lastSessions().length, 1);
    assert.equal(t.lastSessions()[0].id, quizId);

    t.apps.onMessage(bia, { type: "app:join", sessionId: quizId }, t.room);
    t.apps.onMessage(bia, { type: "app:snapshot", sessionId: quizId, data: { board: [] } }, t.room);
    assert.equal(t.lastFor("bia", "app:error").code, "hostOnly");

    t.apps.onMessage(ana, { type: "app:snapshot", sessionId: quizId, data: { board: Array(9).fill(null) } }, t.room);
    assert.deepEqual(t.lastFor("bia", "app:snapshot"), {
      type: "app:snapshot",
      sessionId: quizId,
      snapshot: { board: Array(9).fill(null) },
    });
    assert.deepEqual(t.apps.snapshotOf(t.room, quizId), { board: Array(9).fill(null) });
    assert.equal(t.apps.snapshotOf(t.room, sessionId), null);

    t.apps.onMessage(caio, { type: "app:join", sessionId: quizId }, t.room);
    assert.deepEqual(t.lastFor("caio", "app:joined").snapshot, {
      board: Array(9).fill(null),
    });
  });

  it("removes members from their session and keeps other games running", () => {
    const t = setup();
    const ana = t.makeMember("ana", "Ana");
    const bia = t.makeMember("bia", "Bia");
    const caio = t.makeMember("caio", "Caio");
    const davi = t.makeMember("davi", "Davi");
    t.apps.onMessage(ana, { type: "app:start", appId: "quiz" }, t.room);
    const quizId = t.lastFor("ana", "app:joined").session.id;
    t.apps.onMessage(bia, { type: "app:join", sessionId: quizId }, t.room);
    t.apps.onMessage(ana, { type: "app:snapshot", sessionId: quizId, data: { phase: "question" } }, t.room);
    t.apps.onMessage(caio, { type: "app:start", appId: "tictactoe" }, t.room);
    const tttId = t.lastFor("caio", "app:joined").session.id;
    t.apps.onMessage(davi, { type: "app:join", sessionId: tttId }, t.room);

    // Host leaves the room: the other participant takes over.
    t.room.members.delete("ana");
    t.apps.onMemberRemoved(t.room, "ana");
    let sessions = t.lastSessions();
    const quiz = sessions.find((session) => session.id === quizId);
    assert.equal(quiz.hostId, "bia");
    assert.equal(t.lastFor("bia", "app:snapshot").snapshot.phase, "question");
    assert.equal(sessions.length, 2);

    // Last participant of Quiz leaves: only Tic-Tac-Toe remains.
    t.room.members.delete("bia");
    t.apps.onMemberRemoved(t.room, "bia");
    sessions = t.lastSessions();
    assert.deepEqual(sessions.map((session) => session.id), [tttId]);

    // Last participant of Tic-Tac-Toe leaves: list becomes empty.
    t.room.members.delete("caio");
    t.apps.onMemberRemoved(t.room, "caio");
    t.room.members.delete("davi");
    t.apps.onMemberRemoved(t.room, "davi");
    assert.deepEqual(t.lastSessions(), []);
  });

  it("ends only the targeted session, and only for its host or a manager", () => {
    const t = setup({ canManage: (socket) => socket.id === "mod" });
    const ana = t.makeMember("ana", "Ana");
    const bia = t.makeMember("bia", "Bia");
    const mod = t.makeMember("mod", "Mod");
    const caio = t.makeMember("caio", "Caio");
    t.apps.onMessage(ana, { type: "app:start", appId: "quiz" }, t.room);
    const quizId = t.lastFor("ana", "app:joined").session.id;
    t.apps.onMessage(bia, { type: "app:join", sessionId: quizId }, t.room);
    t.apps.onMessage(caio, { type: "app:start", appId: "tictactoe" }, t.room);
    const tttId = t.lastFor("caio", "app:joined").session.id;

    t.apps.onMessage(bia, { type: "app:end", sessionId: quizId }, t.room);
    assert.equal(t.lastFor("bia", "app:error").code, "hostOnly");
    t.apps.onMessage(mod, { type: "app:end", sessionId: quizId }, t.room);
    assert.deepEqual(t.lastSessions().map((session) => session.id), [tttId]);
    t.apps.onMessage(caio, { type: "app:end", sessionId: tttId }, t.room);
    assert.deepEqual(t.lastSessions(), []);
  });

  it("checks room membership, permission, rate and size limits", () => {
    let allowed = true;
    let clock = 1000;
    let counter = 0;
    const t = setup({ canUse: () => allowed, now: () => clock, ids: () => `sess-${++counter}` });
    const ana = t.makeMember("ana", "Ana");
    const bia = t.makeMember("bia", "Bia");
    t.apps.onMessage(ana, { type: "app:start", appId: "quiz" }, { ...t.room, code: "OUTRA" });
    assert.equal(t.lastFor("ana", "app:error").code, "room");

    t.apps.onMessage(ana, { type: "app:start", appId: "quiz" }, t.room);
    const sessionId = "sess-1";
    t.apps.onMessage(bia, { type: "app:join", sessionId }, t.room);

    allowed = false;
    t.apps.onMessage(bia, { type: "app:message", sessionId, data: { ok: 1 } }, t.room);
    assert.equal(t.lastFor("bia", "app:error").code, "permission");
    // Leaving is always allowed even when the permission was removed.
    t.apps.onMessage(bia, { type: "app:leave", sessionId }, t.room);
    assert.deepEqual(t.lastSessions()[0].participants.map((p) => p.id), ["ana"]);

    allowed = true;
    t.apps.onMessage(ana, {
      type: "app:message",
      sessionId,
      data: { text: "x".repeat(APP_LIMITS.maxMessageBytes + 10) },
    }, t.room);
    assert.equal(t.lastFor("ana", "app:error").code, "tooLarge");

    t.apps.onMessage(bia, { type: "app:join", sessionId }, t.room);
    for (let i = 0; i < APP_LIMITS.maxMessagesPerSecond; i += 1) {
      t.apps.onMessage(ana, { type: "app:message", sessionId, data: { i } }, t.room);
    }
    t.apps.onMessage(ana, { type: "app:message", sessionId, data: { i: 999 } }, t.room);
    assert.equal(t.lastFor("ana", "app:error").code, "rate");
    clock += 1000;
    t.apps.onMessage(ana, { type: "app:message", sessionId, data: { i: 1000 } }, t.room);
    assert.equal(t.lastFor("bia", "app:event").data.i, 1000);
  });

  it("announces every active session when a socket joins or resumes the room", () => {
    const t = setup();
    const ana = t.makeMember("ana", "Ana");
    const bia = t.makeMember("bia", "Bia");
    t.apps.onRoomJoined(bia, t.room);
    assert.deepEqual(t.lastFor("bia", "app:sessions").sessions, []);

    t.apps.onMessage(ana, { type: "app:start", appId: "quiz" }, t.room);
    t.apps.onMessage(bia, { type: "app:start", appId: "tictactoe" }, t.room);
    const caio = t.makeMember("caio", "Caio");
    t.apps.onRoomJoined(caio, t.room);
    const sessions = t.lastFor("caio", "app:sessions").sessions;
    assert.deepEqual(sessions.map((session) => session.appId).sort(), ["quiz", "tictactoe"]);
    assert.ok(sessions.every((session) => session.participants.length === 1));
  });

  it("refuses unknown apps and enforces the per-room session cap", () => {
    const t = setup();
    const ana = t.makeMember("ana", "Ana");
    t.apps.onMessage(ana, { type: "app:start", appId: "unknown" }, t.room);
    assert.equal(t.lastFor("ana", "app:error").code, "unknownApp");

    // Eight sessions are allowed, including several of the same app.
    for (let i = 1; i <= APP_LIMITS.maxSessionsPerRoom; i += 1) {
      const socket = i === 1 ? ana : t.makeMember(`m${i}`, `M${i}`);
      t.apps.onMessage(socket, { type: "app:start", appId: "quiz" }, t.room);
    }
    let sessions = t.lastSessions();
    assert.equal(sessions.length, APP_LIMITS.maxSessionsPerRoom);
    assert.ok(sessions.every((session) => session.appId === "quiz"));

    const extra = t.makeMember("extra", "Extra");
    t.apps.onMessage(extra, { type: "app:start", appId: "quiz" }, t.room);
    assert.equal(t.lastFor("extra", "app:error").code, "roomFull");
    sessions = t.apps.sessionsOf(t.room);
    assert.equal(sessions.length, APP_LIMITS.maxSessionsPerRoom);
  });
});
