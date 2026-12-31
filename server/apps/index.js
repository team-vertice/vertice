// Visual room apps: several apps can run at the same time in a voice room (one
// session per app), each with its own host, relay and snapshot. The server
// never interprets app data and runs no app code.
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
 * @param {(appId: string) => void} [deps.onUsed] records recent app usage
 */
export function createApps({
  send,
  broadcast,
  canUse = () => true,
  canManage = () => false,
  findApp = findBuiltinApp,
  onUsed = null,
  now = () => Date.now(),
  ids = () => randomUUID(),
} = {}) {
  /** @type {Map<string, Map<string, {id:string, appId:string, hostId:string, participants:Set<string>, snapshot:unknown}>>} */
  const sessionsByRoom = new Map();
  const roomsByCode = new Map();

  const error = (socket, code, extra = {}) =>
    send(socket, { type: "app:error", code, ...extra });

  function roomSessions(roomCode) {
    let sessions = sessionsByRoom.get(roomCode);
    if (!sessions) {
      sessions = new Map();
      sessionsByRoom.set(roomCode, sessions);
    }
    return sessions;
  }

  function sessionMap(room) {
    return sessionsByRoom.get(room.code) ?? new Map();
  }

  function sessionById(room, sessionId) {
    const id = String(sessionId ?? "");
    if (!id) return null;
    return sessionMap(room).get(id) ?? null;
  }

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

  function announceSessions(room) {
    const sessions = [...sessionMap(room).values()].map((session) =>
      publicSession(room, session),
    );
    broadcast(room, { type: "app:sessions", sessions });
  }

  function pruneRoomIfEmpty(roomCode) {
    const sessions = sessionsByRoom.get(roomCode);
    if (sessions && sessions.size === 0) {
      sessionsByRoom.delete(roomCode);
      roomsByCode.delete(roomCode);
    }
  }

  function removeParticipant(room, session, memberId) {
    if (!session.participants.delete(memberId)) return false;
    const sessions = sessionMap(room);
    if (session.participants.size === 0) {
      sessions.delete(session.id);
      pruneRoomIfEmpty(room.code);
      return true;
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
    return true;
  }

  function detachFromOtherSessions(room, memberId, exceptId = null) {
    let changed = false;
    for (const session of [...sessionMap(room).values()]) {
      if (exceptId && session.id === exceptId) continue;
      if (!session.participants.has(memberId)) continue;
      removeParticipant(room, session, memberId);
      changed = true;
    }
    return changed;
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

  function noteUsage(appId) {
    if (!onUsed) return;
    try {
      Promise.resolve(onUsed(appId)).catch(() => {});
    } catch {
      /* recent-app recording must not fail app usage */
    }
  }

  function start(socket, room, message) {
    const app = findApp(message.appId);
    if (!app) return error(socket, "unknownApp", { appId: String(message.appId ?? "") });
    const sessions = sessionMap(room);
    if (sessions.size >= APP_LIMITS.maxSessionsPerRoom) {
      const freesSlot = [...sessions.values()].some(
        (session) =>
          session.participants.size === 1 && session.participants.has(socket.id),
      );
      if (!freesSlot) return error(socket, "roomFull", { appId: app.id });
    }
    // One activity per member: starting a new game switches out of the old one.
    // Other sessions of the same app stay alive for their own players.
    detachFromOtherSessions(room, socket.id);
    const session = {
      id: ids(),
      appId: app.id,
      hostId: socket.id,
      participants: new Set([socket.id]),
      snapshot: null,
    };
    roomSessions(room.code).set(session.id, session);
    send(socket, {
      type: "app:joined",
      session: publicSession(room, session),
      you: socket.id,
      snapshot: null,
    });
    announceSessions(room);
    noteUsage(app.id);
  }

  function join(socket, room, message) {
    const session = sessionById(room, message.sessionId);
    if (!session) return error(socket, "missing", { sessionId: message.sessionId ?? null });
    const app = findApp(session.appId);
    const maxPlayers = Math.min(
      app?.maxPlayers ?? APP_LIMITS.maxParticipants,
      APP_LIMITS.maxParticipants,
    );
    const already = session.participants.has(socket.id);
    if (!already && session.participants.size >= maxPlayers)
      return error(socket, "full", { sessionId: session.id, appId: session.appId });
    if (!already) {
      // Switching games leaves the previous one, migrating its host if needed.
      detachFromOtherSessions(room, socket.id, session.id);
      session.participants.add(socket.id);
    }
    send(socket, {
      type: "app:joined",
      session: publicSession(room, session),
      you: socket.id,
      snapshot: session.snapshot ?? null,
    });
    if (!already) announceSessions(room);
    noteUsage(session.appId);
  }

  function leave(socket, room, message) {
    const session = sessionById(room, message.sessionId);
    if (!session) return;
    if (removeParticipant(room, session, socket.id))
      announceSessions(room);
  }

  function end(socket, room, message) {
    const session = sessionById(room, message.sessionId);
    if (!session) return error(socket, "missing", { sessionId: message.sessionId ?? null });
    if (socket.id !== session.hostId && !canManage(socket, room))
      return error(socket, "hostOnly", { sessionId: session.id, appId: session.appId });
    sessionMap(room).delete(session.id);
    pruneRoomIfEmpty(room.code);
    announceSessions(room);
  }

  function relay(socket, room, message) {
    const session = sessionById(room, message.sessionId);
    if (!session) return error(socket, "missing", { sessionId: message.sessionId ?? null });
    if (!session.participants.has(socket.id))
      return error(socket, "notJoined", {
        sessionId: session.id,
        appId: session.appId,
      });
    if (!allowEvent(socket))
      return error(socket, "rate", { sessionId: session.id, appId: session.appId });
    const data = normalizeData(message.data);
    if (jsonBytes(data) > APP_LIMITS.maxMessageBytes)
      return error(socket, "tooLarge", {
        sessionId: session.id,
        appId: session.appId,
      });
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
    const session = sessionById(room, message.sessionId);
    if (!session) return error(socket, "missing", { sessionId: message.sessionId ?? null });
    if (!session.participants.has(socket.id))
      return error(socket, "notJoined", {
        sessionId: session.id,
        appId: session.appId,
      });
    if (socket.id !== session.hostId)
      return error(socket, "hostOnly", {
        sessionId: session.id,
        appId: session.appId,
      });
    if (!allowEvent(socket))
      return error(socket, "rate", { sessionId: session.id, appId: session.appId });
    const snapshot = normalizeData(message.data);
    if (jsonBytes(snapshot) > APP_LIMITS.maxSnapshotBytes)
      return error(socket, "tooLarge", {
        sessionId: session.id,
        appId: session.appId,
      });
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
      roomsByCode.set(room.code, room);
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

    /** Sends the list of active sessions to a socket that just joined/resumed the room. */
    onRoomJoined(socket, room) {
      if (!socket || !room) return;
      if (sessionMap(room).size > 0) roomsByCode.set(room.code, room);
      const sessions = [...sessionMap(room).values()].map((session) =>
        publicSession(room, session),
      );
      send(socket, { type: "app:sessions", sessions });
    },

    /** A room member left or timed out: drop them from every session in the room. */
    onMemberRemoved(room, memberId) {
      if (!room) return;
      let changed = false;
      for (const session of [...sessionMap(room).values()]) {
        if (removeParticipant(room, session, memberId)) changed = true;
      }
      if (changed) {
        announceSessions(room);
        pruneRoomIfEmpty(room.code);
      }
    },

    onRoomRemoved(roomCode) {
      sessionsByRoom.delete(roomCode);
      roomsByCode.delete(roomCode);
    },

    /** Ends every active session of an app (used when it is disabled/removed). */
    endByApp(appId) {
      const id = String(appId ?? "");
      let changed = false;
      for (const [code, sessions] of [...sessionsByRoom.entries()]) {
        let removed = false;
        for (const [sessionId, session] of [...sessions.entries()]) {
          if (session.appId !== id) continue;
          sessions.delete(sessionId);
          removed = true;
          changed = true;
        }
        if (!removed) continue;
        const room = roomsByCode.get(code);
        if (sessions.size === 0) {
          sessionsByRoom.delete(code);
          roomsByCode.delete(code);
        }
        if (room)
          broadcast(room, {
            type: "app:sessions",
            sessions: [...sessions.values()].map((session) =>
              publicSession(room, session),
            ),
          });
      }
      return changed;
    },

    sessionsOf(room) {
      if (!room) return [];
      return [...sessionMap(room).values()].map((session) =>
        publicSession(room, session),
      );
    },

    snapshotOf(room, sessionId) {
      const session = room && sessionById(room, sessionId);
      return session ? (session.snapshot ?? null) : null;
    },
  };
}
