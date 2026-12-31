// Visual room apps: one active session per voice room, opaque event relay and
// host snapshot. The server never interprets app data and runs no app code.
import { randomUUID } from "node:crypto";
import { APP_LIMITS, findBuiltinApp } from "../../shared/apps.js";

const APP_MESSAGE_TYPES = new Set([
  "app:start",
  "app:join",
  "app:leave",
  "app:end",
  "app:message",
  "app:snapshot",
]);

function publicSession(room, session) {
  const participants = [];
  for (const id of session.participants) {
    const member = room.members?.get(id);
    if (!member) continue;
    participants.push({
      id,
      name: String(member.name ?? member.socket?.name ?? ""),
    });
  }
  const host = room.members?.get(session.hostId);
  return {
    id: session.id,
    appId: session.appId,
    hostId: session.hostId,
    hostName: String(host?.name ?? host?.socket?.name ?? ""),
    participants,
  };
}

function jsonBytes(value) {
  try {
    const text = JSON.stringify(value);
    if (text === undefined) return Infinity;
    return Buffer.byteLength(text);
  } catch {
    return Infinity;
  }
}

function normalizeData(value) {
  return value === undefined ? null : value;
}

/**
 * @param {object} deps
 * @param {(socket: object, message: object) => void} deps.send
 * @param {(room: object, message: object, exceptId?: string | null) => void} deps.broadcast
 * @param {(socket: object, code: string) => boolean} [deps.canUse]
 * @param {(socket: object, room: object) => boolean} [deps.canManage]
 * @param {() => number} [deps.now]
 * @param {() => string} [deps.ids]
 */
export function createApps({
  send,
  broadcast,
  canUse = () => true,
  canManage = () => false,
  now = () => Date.now(),
  ids = () => randomUUID(),
} = {}) {
  /** @type {Map<string, {id:string, appId:string, hostId:string, participants:Set<string>, snapshot:unknown}>} */
  const sessions = new Map();

  const error = (socket, code, extra = {}) =>
    send(socket, { type: "app:error", code, ...extra });

  const activeSession = (room) => sessions.get(room.code) ?? null;

  function sessionFor(socket, room) {
    if (!socket || !room) return null;
    if (room.tipo === "texto") return null;
    if (socket.roomCode !== room.code) return null;
    const member = room.members?.get(socket.id);
    if (!member || member.socket !== socket) return null;
    return room;
  }

  function sendToParticipants(room, session, message, exceptId = null) {
    for (const id of session.participants) {
      if (id === exceptId) continue;
      const member = room.members?.get(id);
      if (member) send(member.socket, message);
    }
  }

  function announce(room, session) {
    broadcast(room, {
      type: "app:session",
      session: session ? publicSession(room, session) : null,
    });
  }

  function removeParticipant(room, session, memberId) {
    if (!session.participants.delete(memberId)) return;
    if (session.participants.size === 0) {
      sessions.delete(room.code);
      broadcast(room, { type: "app:session", session: null });
      return;
    }
    if (!session.participants.has(session.hostId)) {
      const nextHost = session.participants.values().next().value;
      session.hostId = nextHost;
      const nextMember = room.members?.get(nextHost);
      if (nextMember)
        send(nextMember.socket, {
          type: "app:snapshot",
          sessionId: session.id,
          snapshot: session.snapshot ?? null,
        });
    }
    broadcast(room, { type: "app:session", session: publicSession(room, session) });
  }

  function allowEvent(socket) {
    const current = now();
    const bucket = socket.appEvents;
    if (!bucket || current - bucket.since >= 1000) {
      socket.appEvents = { since: current, count: 1 };
      return true;
    }
    if (bucket.count >= APP_LIMITS.maxMessagesPerSecond) return false;
    bucket.count += 1;
    return true;
  }

  function start(socket, room, message) {
    const app = findBuiltinApp(message.appId);
    if (!app) return error(socket, "unknownApp");
    const existing = activeSession(room);
    if (existing)
      return error(socket, "active", {
        appId: existing.appId,
        sessionId: existing.id,
      });
    const session = {
      id: ids(),
      appId: app.id,
      hostId: socket.id,
      participants: new Set([socket.id]),
      snapshot: null,
    };
    sessions.set(room.code, session);
    send(socket, {
      type: "app:joined",
      session: publicSession(room, session),
      you: socket.id,
      snapshot: null,
    });
    announce(room, session);
  }

  function join(socket, room, message) {
    const session = activeSession(room);
    if (!session) return error(socket, "missing");
    if (message.sessionId && String(message.sessionId) !== session.id)
      return error(socket, "missing");
    const app = findBuiltinApp(session.appId);
    const maxPlayers = Math.min(
      app?.maxPlayers ?? APP_LIMITS.maxParticipants,
      APP_LIMITS.maxParticipants,
    );
    const already = session.participants.has(socket.id);
    if (!already && session.participants.size >= maxPlayers)
      return error(socket, "full", { sessionId: session.id });
    if (!already) session.participants.add(socket.id);
    send(socket, {
      type: "app:joined",
      session: publicSession(room, session),
      you: socket.id,
      snapshot: session.snapshot ?? null,
    });
    if (!already) announce(room, session);
  }

  function leave(socket, room, message) {
    const session = activeSession(room);
    if (!session) return;
    if (message.sessionId && String(message.sessionId) !== session.id) return;
    const wasParticipant = session.participants.has(socket.id);
    if (wasParticipant) removeParticipant(room, session, socket.id);
    send(socket, { type: "app:left", sessionId: session.id });
  }

  function end(socket, room, message) {
    const session = activeSession(room);
    if (!session) return error(socket, "missing");
    if (message.sessionId && String(message.sessionId) !== session.id)
      return error(socket, "missing");
    if (socket.id !== session.hostId && !canManage(socket, room))
      return error(socket, "hostOnly", { sessionId: session.id });
    sessions.delete(room.code);
    announce(room, null);
  }

  function relay(socket, room, message) {
    const session = activeSession(room);
    if (!session) return error(socket, "missing");
    if (message.sessionId && String(message.sessionId) !== session.id)
      return error(socket, "missing");
    if (!session.participants.has(socket.id))
      return error(socket, "notJoined", { sessionId: session.id });
    if (!allowEvent(socket))
      return error(socket, "rate", { sessionId: session.id });
    const data = normalizeData(message.data);
    if (jsonBytes(data) > APP_LIMITS.maxMessageBytes)
      return error(socket, "tooLarge", { sessionId: session.id });
    sendToParticipants(
      room,
      session,
      {
        type: "app:event",
        sessionId: session.id,
        from: socket.id,
        data,
      },
      socket.id,
    );
  }

  function saveSnapshot(socket, room, message) {
    const session = activeSession(room);
    if (!session) return error(socket, "missing");
    if (message.sessionId && String(message.sessionId) !== session.id)
      return error(socket, "missing");
    if (!session.participants.has(socket.id))
      return error(socket, "notJoined", { sessionId: session.id });
    if (socket.id !== session.hostId)
      return error(socket, "hostOnly", { sessionId: session.id });
    if (!allowEvent(socket))
      return error(socket, "rate", { sessionId: session.id });
    const snapshot = normalizeData(message.data);
    if (jsonBytes(snapshot) > APP_LIMITS.maxSnapshotBytes)
      return error(socket, "tooLarge", { sessionId: session.id });
    session.snapshot = snapshot;
    sendToParticipants(room, session, {
      type: "app:snapshot",
      sessionId: session.id,
      snapshot,
    });
  }

  return {
    onMessage(socket, message, room) {
      if (!message || !APP_MESSAGE_TYPES.has(message.type)) return;
      if (!sessionFor(socket, room))
        return error(socket, "room", { sessionId: message.sessionId ?? null });
      if (message.type !== "app:leave" && !canUse(socket, room.code))
        return error(socket, "permission", {
          appId: message.appId,
          sessionId: message.sessionId,
        });
      switch (message.type) {
        case "app:start":
          return start(socket, room, message);
        case "app:join":
          return join(socket, room, message);
        case "app:leave":
          return leave(socket, room, message);
        case "app:end":
          return end(socket, room, message);
        case "app:message":
          return relay(socket, room, message);
        case "app:snapshot":
          return saveSnapshot(socket, room, message);
        default:
          return error(socket, "invalid");
      }
    },

    /** Sends the current session to a socket that just joined/resumed the room. */
    onRoomJoined(socket, room) {
      if (!socket || !room) return;
      const session = activeSession(room);
      send(socket, {
        type: "app:session",
        session: session ? publicSession(room, session) : null,
      });
    },

    /** A room member left or timed out: drop them from the session and migrate host. */
    onMemberRemoved(room, memberId) {
      if (!room) return;
      const session = activeSession(room);
      if (!session) return;
      removeParticipant(room, session, memberId);
    },

    onRoomRemoved(roomCode) {
      sessions.delete(roomCode);
    },

    sessionOf(room) {
      const session = room && activeSession(room);
      return session ? publicSession(room, session) : null;
    },

    snapshotOf(room) {
      return activeSession(room)?.snapshot ?? null;
    },
  };
}
