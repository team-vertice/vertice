// Composição explícita das dependências do cliente.
import "../infrastructure/desktop/bridge.js";
import "../infrastructure/websocket/socket.js";
import "../config/server.js";
import "../config/quality.js";
import "../shared/utils/text.js";
import "../features/audio/audio.service.js";
import "../features/presence/presence.service.js";
import "../features/rooms/room.service.js";
import "../features/rtc/peer.service.js";
import "../features/ui/ui.service.js";
import "../features/screen/screen.service.js";
import "../features/sharing/share-picker.service.js";
import "../features/signaling/signaling.service.js";
import "../features/auth/auth.service.js";
import { startApp } from "./start-app.js";

export function createApp() {
  return { start: startApp };
}

globalThis.createApp = createApp;
