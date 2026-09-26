import { send } from "../../shared/utils/socket.js";
import { text } from "../../shared/utils/text.js";

export function handleSignalingMessage(socket, message, sockets) {
  if (message.type !== "signal") return false;

  // Fora de uma sala, não existe sinalização válida.
  if (!socket.roomCode) return true;

  const target = sockets.get(text(message.to, 64));

  if (target && target.roomCode === socket.roomCode) {
    send(target, {
      type: "signal",
      from: socket.id,
      signal: message.signal,
    });
  }

  return true;
}
