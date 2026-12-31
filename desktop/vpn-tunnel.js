// Loopback TCP forwarder for local VPN rooms.
//
// The embedded server of a local VPN host speaks plain HTTP on the mesh IP
// (for example http://10.240.1.2:8081). Chromium only exposes microphone,
// camera and screen capture in a secure context, and an HTTP mesh IP is not
// one. Loading the same server through http://127.0.0.1:<port> gives the page
// a secure origin while this module forwards every TCP connection (HTTP,
// WebSocket, uploads) to the host through the VPN adapter.
import { createServer, connect } from "node:net";

const RETRYABLE_LISTEN = new Set(["EADDRINUSE", "EACCES"]);

function validPort(value) {
  return Number.isInteger(value) && value >= 1 && value <= 65535;
}

function listen(port) {
  return new Promise((resolve, reject) => {
    const server = createServer();
    const ready = () => {
      server.removeListener("error", failed);
      resolve(server);
    };
    const failed = (error) => {
      server.removeListener("listening", ready);
      reject(error);
    };
    server.once("listening", ready);
    server.once("error", failed);
    server.listen({ host: "127.0.0.1", port });
  });
}

/**
 * Opens a loopback-only tunnel to `host:port`.
 *
 * `preferredPort` keeps the page origin (and its localStorage) stable across
 * launches. When it is busy the next nearby ports are tried and, if all fail,
 * the system picks a free one; `port` reports what was actually used.
 */
export async function openVpnTunnel({
  host,
  port,
  preferredPort = 0,
  attempts = 20,
}) {
  const targetHost = String(host ?? "").trim();
  if (!targetHost || !validPort(Number(port)))
    throw new Error("Invalid VPN tunnel target.");

  let server = null;
  if (validPort(Number(preferredPort))) {
    const start = Number(preferredPort);
    for (
      let offset = 0;
      offset < attempts && start + offset <= 65535;
      offset += 1
    ) {
      try {
        server = await listen(start + offset);
        break;
      } catch (error) {
        if (!RETRYABLE_LISTEN.has(error?.code)) throw error;
      }
    }
  }
  if (!server) server = await listen(0);

  const localPort = server.address().port;
  const sockets = new Set();
  let closing = null;

  const track = (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    return socket;
  };

  server.on("connection", (client) => {
    track(client);
    const upstream = track(connect({ host: targetHost, port: Number(port) }));
    const destroyBoth = () => {
      if (!client.destroyed) client.destroy();
      if (!upstream.destroyed) upstream.destroy();
    };
    client.on("error", destroyBoth);
    upstream.on("error", destroyBoth);
    client.on("close", () => {
      if (!upstream.destroyed) upstream.destroy();
    });
    upstream.on("close", () => {
      if (!client.destroyed) client.destroy();
    });
    client.pipe(upstream);
    upstream.pipe(client);
  });
  // Listener errors after startup (for example when closing) must not become
  // uncaught exceptions; active sockets are torn down by `close`.
  server.on("error", () => {});

  const close = () => {
    if (closing) return closing;
    closing = new Promise((resolve) => {
      for (const socket of sockets) {
        if (!socket.destroyed) socket.destroy();
      }
      sockets.clear();
      if (!server.listening) {
        resolve();
        return;
      }
      server.close(() => resolve());
    });
    return closing;
  };

  return {
    host: "127.0.0.1",
    port: localPort,
    url: `http://127.0.0.1:${localPort}`,
    close,
  };
}
