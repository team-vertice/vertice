import { randomUUID } from "node:crypto";

import { send } from "../../shared/utils/socket.js";
import { roomList, leaveRoom } from "../../features/rooms/room.service.js";
import { handleClientMessage } from "./message-handler.js";
import { getIceServers } from "../../config/ice.js";

export const sockets = new Map();

export function handleConnection(socket) {
  socket.id = randomUUID();
  socket.presence = {
    muted: true,
    screenSharing: false,
    deafened: false,
  };

  sockets.set(socket.id, socket);

  socket.on("error", (error) => {
    console.error("Socket com erro:", error.message);
  });

  // The client needs to know its own id to avoid treating itself as a remote peer.
  send(socket, {
    type: "session",
    id: socket.id,
  });

  send(socket, {
    type: "ice-config",
    servers: getIceServers(),
  });

  send(socket, {
    type: "rooms",
    rooms: roomList(),
  });

  socket.on("message", (raw) => {
    let message;

    try {
      message = JSON.parse(raw.toString());
    } catch {
      send(socket, {
        type: "error",
        message: "Mensagem inválida.",
      });
      return;
    }

    // One malformed message cannot bring down the entire server.
    try {
      handleClientMessage(socket, message, { sockets });
    } catch (error) {
      console.error("Mensagem rejeitada:", error);
      send(socket, {
        type: "error",
        message: "Não entendi essa mensagem.",
      });
    }
  });

  socket.on("close", () => {
    leaveRoom(socket, sockets);
    sockets.delete(socket.id);
  });
}
