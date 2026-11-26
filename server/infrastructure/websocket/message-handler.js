import { send } from "../../shared/utils/socket.js";
import {
  createRoom,
  joinRoom,
  leaveRoom,
} from "../../features/rooms/room.service.js";
import { handleAuthMessage } from "../../features/auth/auth.service.js";
import { handlePresenceMessage } from "../../features/presence/presence.service.js";
import { handleSignalingMessage } from "../../features/signaling/signaling.service.js";

export function handleClientMessage(socket, message, context) {
  // Auth is the only feature that can be used before identity.
  if (handleAuthMessage(socket, message)) return;

  // From here down everything requires identity.
  if (!socket.name) {
    send(socket, {
      type: "error",
      message: "Entre com um nome antes de usar as salas.",
    });
    return;
  }

  if (message.type === "create-room") {
    createRoom(socket, message.code, context.sockets);
    return;
  }

  if (message.type === "join-room") {
    joinRoom(socket, message.code, context.sockets);
    return;
  }

  if (handlePresenceMessage(socket, message)) return;

  if (handleSignalingMessage(socket, message, context.sockets)) return;

  if (message.type === "leave-room") {
    leaveRoom(socket, context.sockets);
    return;
  }
}
