// Visual app sessions: room isolation, relay, snapshots, limits and host migration.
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
  const lastBroadcast = (type = "app:session") =>
    [...broadcasts].reverse().find((message) => message.type === type);
  const joinRoom = (socket) => {
    room.members.set(socket.id, { id: socket.id, name: socket.name, socket });
  };
  return { apps, room, sent, broadcasts, makeMember, forSocket, lastFor, lastBroadcast, joinRoom };
}

describe("visual app sessions", () => {
  it("starts a built-in app and broadcasts the session to the room", () => {
    const t = setup();
    const ana = t.makeMember("ana-id", "Ana");
    t.apps.onMessage(ana, { type: "app:start", appId: "quiz" }, t.room);

    const joined = t.lastFor("ana-id", "app:joined");
    assert.equal(joined.session.appId, "quiz");
    assert.equal(joined.you, "ana-id");
    assert.equal(joined.snapshot, null);
    assert.deepEqual(joined.session.participants, [{ id: "ana-id", name: "Ana" }]);
    assert.equal(joined.session.hostId, "ana-id");
    const broadcast = t.lastBroadcast();
    assert.equal(broadcast.type, "app:session");
    assert.equal(broadcast.session.id, joined.session.id);
  });

  it("only one app can be active per room, and unknown apps are refused", () => {
    const t = setup();
    const ana = t.makeMember("ana", "Ana");
    const bia = t.makeMember("bia", "Bia");
    t.apps.onMessage(ana, { type: "app:start", appId: "unknown" }, t.room);
    assert.equal(t.lastFor("ana", "app:error").code, "unknownApp");

    t.apps.onMessage(ana, { type: "app:start", appId: "quiz" }, t.room);
    t.apps.onMessage(bia, { type: "app:start", appId: "tictactoe" }, t.room);
    const error = t.lastFor("bia", "app:error");
    assert.equal(error.code, "active");
    assert.equal(error.appId, "quiz");
  });

  it("relays events to the other participants and validates the sender", () => {
    const t = setup();
    const ana = t.makeMember("ana", "Ana");
    const bia = t.makeMember("bia", "Bia");
    const caio = t.makeMember("caio", "Caio");
    t.apps.onMessage(ana, { type: "app:start", appId: "quiz" }, t.room);
    t.apps.onMessage(bia, { type: "app:join", sessionId: t.lastBroadcast().session.id }, t.room);
    const sessionId = t.lastBroadcast().session.id;

    t.apps.onMessage(caio, { type: "app:message", sessionId, data: { kind: "state" } }, t.room);
    assert.equal(t.lastFor("caio", "app:error").code, "notJoined");
    assert.equal(t.lastFor("ana", "app:event"), undefined);

    t.apps.onMessage(ana, { type: "app:message", sessionId, data: { kind: "state", n: 1 } }, t.room);
    const received = t.lastFor("bia", "app:event");
    assert.deepEqual(received, {
      type: "app:event",
      sessionId,
      from: "ana",
      data: { kind: "state", n: 1 },
    });
    assert.equal(t.lastFor("ana", "app:event"), undefined, "sender does not receive its own event");
  });

  it("stores the host snapshot and sends it to late joiners", () => {
    const t = setup();
    const ana = t.makeMember("ana", "Ana");
    const bia = t.makeMember("bia", "Bia");
    const caio = t.makeMember("caio", "Caio");
    t.apps.onMessage(ana, { type: "app:start", appId: "tictactoe" }, t.room);
    const sessionId = t.lastBroadcast().session.id;
    t.apps.onMessage(bia, { type: "app:join", sessionId }, t.room);

    t.apps.onMessage(bia, { type: "app:snapshot", sessionId, data: { board: [] } }, t.room);
    assert.equal(t.lastFor("bia", "app:error").code, "hostOnly");

    t.apps.onMessage(ana, { type: "app:snapshot", sessionId, data: { board: Array(9).fill(null) } }, t.room);
    assert.deepEqual(t.lastFor("bia", "app:snapshot"), {
      type: "app:snapshot",
      sessionId,
      snapshot: { board: Array(9).fill(null) },
    });
    assert.deepEqual(t.apps.snapshotOf(t.room), { board: Array(9).fill(null) });

    t.apps.onMessage(caio, { type: "app:join", sessionId }, t.room);
    assert.deepEqual(t.lastFor("caio", "app:joined").snapshot, {
      board: Array(9).fill(null),
    });
  });

  it("migrates the host when they leave and closes the session with the last participant", () => {
    const t = setup();
    const ana = t.makeMember("ana", "Ana");
    const bia = t.makeMember("bia", "Bia");
    t.apps.onMessage(ana, { type: "app:start", appId: "quiz" }, t.room);
    const sessionId = t.lastBroadcast().session.id;
    t.apps.onMessage(bia, { type: "app:join", sessionId }, t.room);
    t.apps.onMessage(ana, { type: "app:snapshot", sessionId, data: { phase: "question" } }, t.room);

    t.room.members.delete("ana");
    t.apps.onMemberRemoved(t.room, "ana");
    const promoted = t.lastBroadcast();
    assert.equal(promoted.session.hostId, "bia");
    assert.deepEqual(promoted.session.participants.map((p) => p.id), ["bia"]);
    assert.equal(t.lastFor("bia", "app:snapshot").snapshot.phase, "question");

    t.room.members.delete("bia");
    t.apps.onMemberRemoved(t.room, "bia");
    assert.equal(t.lastBroadcast().session, null);
  });

  it("ends a session only for the host or a room manager", () => {
    const t = setup({ canManage: (socket) => socket.id === "mod" });
    const ana = t.makeMember("ana", "Ana");
    const bia = t.makeMember("bia", "Bia");
    const mod = t.makeMember("mod", "Mod");
    t.apps.onMessage(ana, { type: "app:start", appId: "quiz" }, t.room);
    const sessionId = t.lastBroadcast().session.id;
    t.apps.onMessage(bia, { type: "app:join", sessionId }, t.room);

    t.apps.onMessage(bia, { type: "app:end", sessionId }, t.room);
    assert.equal(t.lastFor("bia", "app:error").code, "hostOnly");
    t.apps.onMessage(mod, { type: "app:end", sessionId }, t.room);
    assert.equal(t.lastBroadcast().session, null);
  });

  it("checks room membership, permission, rate and size limits", () => {
    let allowed = true;
    let clock = 1000;
    const t = setup({ canUse: () => allowed, now: () => clock, ids: () => "sess-1" });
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
    assert.equal(t.lastFor("bia", "app:left").sessionId, sessionId);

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

  it("announces the current session when a socket joins or resumes the room", () => {
    const t = setup();
    const ana = t.makeMember("ana", "Ana");
    const bia = t.makeMember("bia", "Bia");
    t.apps.onRoomJoined(bia, t.room);
    assert.equal(t.lastFor("bia", "app:session").session, null);

    t.apps.onMessage(ana, { type: "app:start", appId: "quiz" }, t.room);
    t.apps.onRoomJoined(bia, t.room);
    const current = t.lastFor("bia", "app:session").session;
    assert.equal(current.id, t.lastBroadcast().session.id);
    assert.equal(current.appId, "quiz");
    assert.deepEqual(current.participants.map((p) => p.id), ["ana"]);
  });
});
