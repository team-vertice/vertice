import { createVerticeServer } from "./create-server.js";
import { defaultPort } from "../config/server.js";

export function startVerticeServer({
  port = defaultPort,
  host,
  fallbackToFreePort = false,
} = {}) {
  const { server, websocket, protocol } = createVerticeServer();

  return new Promise((resolve, reject) => {
    let retried = false;

    server.on("error", (error) => {
      if (error.code === "EADDRINUSE" && fallbackToFreePort && !retried) {
        retried = true;
        console.warn(`Porta ${port} ocupada; escolhendo uma porta livre.`);
        server.listen(0, host);
        return;
      }

      reject(error);
    });

    server.on("listening", () => {
      const address = server.address();
      const activePort =
        typeof address === "object" && address ? address.port : port;

      resolve({
        server,
        websocket,
        protocol,
        port: activePort,
        url: `${protocol}://localhost:${activePort}`,
        close: () =>
          new Promise((done) => {
            for (const client of websocket.clients) client.terminate();
            websocket.close(() => server.close(() => done()));
          }),
      });
    });

    server.listen(port, host);
  });
}
