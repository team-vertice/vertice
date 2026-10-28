import { randomBytes } from "node:crypto";

import { rooms, permanentRooms } from "./room.store.js";
import { text } from "../../shared/utils/text.js";
import { send } from "../../shared/utils/socket.js";

export function roomList() {
  return [...rooms.values()].map(
    ({ code, name, description, icon, members }) => ({
      code,
      name,
      description,
      icon,
      count: members.size,
    }),
  );
}

export function announceRooms(sockets) {
  for (const client of sockets.values()) {
    send(client, { type: "rooms", rooms: roomList() });
  }
}

export function leaveRoom(socket, sockets, { announce = true } = {}) {
  if (!socket.roomCode) return;

  const room = rooms.get(socket.roomCode);
  socket.roomCode = null;

  if (!room) return;

  room.members.delete(socket.id);

  broadcast(room, { type: "peer-left", id: socket.id });

  // Room created by user and now empty: disappear from the list instead of accumulating.
  if (!permanentRooms.has(room.code) && room.members.size === 0) {
    rooms.delete(room.code);
  }

  if (announce) announceRooms(sockets);
}

export function broadcast(room, message, exceptId = null) {
  for (const member of room.members.values()) {
    if (member.id !== exceptId) {
      send(member.socket, message);
    }
  }
}

function roomSnapshot(room, socket) {
  return [...room.members.values()]
    .filter((member) => member.id !== socket.id)
    .map(({ id, name, account, muted, screenSharing, deafened }) => ({
      id,
      name,
      account,
      muted,
      screenSharing,
      deafened,
    }));
}

export function createRoom(socket, requestedName, sockets) {
  const code = (
    text(requestedName, 32) || randomBytes(3).toString("hex")
  )
    .replace(/[^a-z0-9]/gi, "")
    .toUpperCase()
    .slice(0, 8);

  if (!code || rooms.has(code)) {
    return send(socket, {
      type: "error",
      message: "Esse código de sala já está em uso.",
    });
  }

  rooms.set(code, {
    code,
    name: "Nova sala",
    description: "sala privada por convite",
    icon: "✦",
    owner: socket.user?.id || null,
    members: new Map(),
  });

  send(socket, { type: "room-created", code });

  // Join now: a room without members would never be cleaned and would remain on the list.
  joinRoom(socket, code, sockets);
}

export function joinRoom(socket, code, sockets) {
  const normalizedCode = text(code, 8).toUpperCase();
  const room = rooms.get(normalizedCode);

  if (!room) {
    return send(socket, {
      type: "error",
      message: "Sala não encontrada. Confira o código.",
    });
  }

  leaveRoom(socket, sockets, { announce: false });

  socket.roomCode = normalizedCode;

  // Anyone who changes rooms with an open microphone remains open for new people
  // colleagues; before the server forced `muted: true`.
  const presence = socket.presence || {
    muted: true,
    screenSharing: false,
    deafened: false,
  };

  room.members.set(socket.id, {
    id: socket.id,
    socket,
    name: socket.name,
    account: Boolean(socket.user),
    muted: presence.muted,
    screenSharing: presence.screenSharing,
    deafened: presence.deafened,
  });

  send(socket, {
    type: "room-joined",
    room: {
      code: room.code,
      name: room.name,
      description: room.description,
      icon: room.icon,
    },
    peers: roomSnapshot(room, socket),
  });

  broadcast(
    room,
    {
      type: "peer-joined",
      peer: {
        id: socket.id,
        name: socket.name,
        account: Boolean(socket.user),
        muted: presence.muted,
        screenSharing: presence.screenSharing,
        deafened: presence.deafened,
      },
    },
    socket.id,
  );

  announceRooms(sockets);
}

export function updateMember(socket, values) {
  const room = rooms.get(socket.roomCode);
  const member = room?.members.get(socket.id);

  if (!member) return;

  Object.assign(member, values);

  broadcast(
    room,
    {
      type: "peer-updated",
      peer: {
        id: member.id,
        name: member.name,
        account: member.account,
        muted: member.muted,
        screenSharing: member.screenSharing,
        deafened: member.deafened,
      },
    },
    socket.id,
  );
}
