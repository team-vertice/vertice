import assert from "node:assert/strict";
import { createServer as createHttpServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { after, before, describe, it } from "node:test";
import { WebSocket, WebSocketServer } from "ws";
import { openVpnTunnel } from "./vpn-tunnel.js";

describe("VPN loopback tunnel", () => {
  let target;
  let targetPort;
  let wsTarget;
  const tunnels = [];

  before(async () => {
    target = createHttpServer((request, response) => {
      response.writeHead(200, {
        "Content-Type": "text/plain",
        "Access-Control-Allow-Origin": "*",
      });
      response.end(`ok:${request.url}:${request.headers.host}`);
    });
    wsTarget = new WebSocketServer({ server: target, path: "/ws" });
    wsTarget.on("connection", (socket) => {
      socket.on("message", (message) => socket.send(`echo:${message}`));
    });
    await new Promise((resolve) => target.listen(0, "127.0.0.1", resolve));
    targetPort = target.address().port;
  });

  after(async () => {
    for (const tunnel of tunnels) await tunnel.close();
    await new Promise((resolve) => wsTarget.close(() => resolve()));
    await new Promise((resolve) => target.close(() => resolve()));
  });

  it("forwards HTTP and WebSocket through a loopback secure origin", async () => {
    const tunnel = await openVpnTunnel({
      host: "127.0.0.1",
      port: targetPort,
    });
    tunnels.push(tunnel);
    assert.equal(tunnel.host, "127.0.0.1");
    assert.match(tunnel.url, /^http:\/\/127\.0\.0\.1:\d+$/);

    const response = await fetch(`${tunnel.url}/server-info`);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), `ok:/server-info:127.0.0.1:${tunnel.port}`);

    const socket = new WebSocket(
      `ws://127.0.0.1:${tunnel.port}/ws`,
    );
    const echoed = await new Promise((resolve, reject) => {
      socket.once("error", reject);
      socket.once("open", () => socket.send("ola"));
      socket.once("message", (message) => resolve(String(message)));
    });
    assert.equal(echoed, "echo:ola");
    socket.close();
  });

  it("uses the preferred port and falls back when it is busy", async () => {
    const first = await openVpnTunnel({
      host: "127.0.0.1",
      port: targetPort,
    });
    tunnels.push(first);
    const again = await openVpnTunnel({
      host: "127.0.0.1",
      port: targetPort,
      preferredPort: first.port,
    });
    tunnels.push(again);
    assert.ok(again.port > first.port);
    assert.ok(again.port <= first.port + 20);

    const occupied = createNetServer();
    await new Promise((resolve) =>
      occupied.listen(0, "127.0.0.1", resolve),
    );
    const busyPort = occupied.address().port;
    const fallback = await openVpnTunnel({
      host: "127.0.0.1",
      port: targetPort,
      preferredPort: busyPort,
    });
    tunnels.push(fallback);
    assert.notEqual(fallback.port, busyPort);
    const response = await fetch(`${fallback.url}/x`);
    assert.equal(response.status, 200);
    await new Promise((resolve) => occupied.close(resolve));
  });

  it("closes active connections and releases the port", async () => {
    const tunnel = await openVpnTunnel({
      host: "127.0.0.1",
      port: targetPort,
    });
    const response = await fetch(`${tunnel.url}/x`);
    assert.equal(response.status, 200);
    const port = tunnel.port;
    await tunnel.close();

    await assert.rejects(fetch(`${tunnel.url}/x`));
    const rebind = createNetServer();
    await new Promise((resolve, reject) => {
      rebind.once("error", reject);
      rebind.listen(port, "127.0.0.1", resolve);
    });
    await new Promise((resolve) => rebind.close(resolve));
  });

  it("rejects an invalid target", async () => {
    await assert.rejects(openVpnTunnel({ host: "", port: 8081 }));
    await assert.rejects(openVpnTunnel({ host: "127.0.0.1", port: 0 }));
  });
});
