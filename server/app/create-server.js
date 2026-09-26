import http from "node:http";
import https from "node:https";
import { readFileSync } from "node:fs";

import { WebSocketServer } from "ws";

import { requestHandler } from "../infrastructure/http/http-handler.js";
import { handleConnection } from "../infrastructure/websocket/connection-handler.js";
import { getIceServers } from "../config/ice.js";

export function createVerticeServer() {
  const secure = Boolean(process.env.HTTPS_KEY && process.env.HTTPS_CERT);

  const server = secure
    ? https.createServer(
        {
          key: readFileSync(process.env.HTTPS_KEY),
          cert: readFileSync(process.env.HTTPS_CERT),
        },
        requestHandler,
      )
    : http.createServer(requestHandler);

  const websocket = new WebSocketServer({ server });

  websocket.on("connection", handleConnection);

  return {
    server,
    websocket,
    protocol: secure ? "https" : "http",
    iceServers: getIceServers(),
  };
}
