import { updateMember } from "../rooms/room.service.js";

export function handlePresenceMessage(socket, message) {
  if (message.type !== "presence") return false;

  socket.presence = {
    muted: Boolean(message.muted),
    screenSharing: Boolean(message.screenSharing),
    deafened: Boolean(message.deafened),
  };

  updateMember(socket, {
    ...socket.presence,
    name: socket.name,
  });

  return true;
}
