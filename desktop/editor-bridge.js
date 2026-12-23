// Local editing bridge hosted by the Vértice Electron main process.
//
// The VS Code extension talks to a loopback-only HTTP endpoint created here,
// while the app renderer talks to the same sessions through Electron IPC. The
// Vértice server is not involved: local themes keep syncing even when the
// embedded server is restarting or the app is connected to a remote server.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";

const MAX_BODY_BYTES = 128 * 1024 * 1024;
const DEFAULT_IDLE_MS = 30 * 60 * 1000;
const DEFAULT_WAIT_MS = 20_000;
const MAX_WAIT_MS = 25_000;
const DEFAULT_EDITOR_BRIDGE_PORT = 8096;
const LOOPBACK_ORIGIN = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;

export {
  DEFAULT_EDITOR_BRIDGE_PORT,
  DEFAULT_IDLE_MS,
  DEFAULT_WAIT_MS,
  MAX_WAIT_MS,
};

function isLoopbackAddress(address) {
  const value = String(address ?? "").trim().toLowerCase();
  if (!value) return false;
  if (value === "::1" || value === "localhost") return true;
  const plain = value.startsWith("::ffff:")
    ? value.slice("::ffff:".length)
    : value;
  return /^127(?:\.\d{1,3}){3}$/.test(plain);
}

function requestIsLoopback(request) {
  return isLoopbackAddress(request?.socket?.remoteAddress);
}

function sameToken(expected, received) {
  const a = Buffer.from(String(expected ?? ""));
  const b = Buffer.from(String(received ?? ""));
  if (!a.length || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function tokenOf(request, url) {
  const auth = String(request.headers.authorization ?? "").trim();
  if (/^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, "").trim();
  return String(url.searchParams.get("token") ?? "").trim();
}

function bridgeError(status, message, code) {
  const error = new Error(message);
  error.status = status;
  if (code) error.code = code;
  return error;
}

async function readJsonBody(request, limit = MAX_BODY_BYTES) {
  const chunks = [];
  let total = 0;
  for await (const chunk of request) {
    total += chunk.length;
    if (total > limit) {
      throw bridgeError(413, "Request body is too large.");
    }
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw bridgeError(400, "Invalid JSON.");
  }
}

function clampWait(requestedWait, fallback = DEFAULT_WAIT_MS) {
  const value = Number(requestedWait);
  return Math.max(
    0,
    Math.min(
      MAX_WAIT_MS,
      Number.isFinite(value) && value >= 0 ? value : fallback,
    ),
  );
}

export function createEditorBridge({
  log = null,
  idleMs = DEFAULT_IDLE_MS,
  now = Date.now,
} = {}) {
  const sessions = new Map();
  const pendingWaiters = new Set();
  let closed = false;

  function publicSession(session) {
    return {
      id: session.id,
      token: session.token,
      initiator: session.initiator,
      themeId: session.themeId,
      name: session.name,
      request: session.request,
      createdAt: session.createdAt,
      appActive: isAppActive(session),
    };
  }

  function isAppActive(session) {
    return Boolean(
      session.appLastSeenAt && now() - session.appLastSeenAt < 60_000,
    );
  }

  function pendingSessions() {
    return [...sessions.values()]
      .filter(
        (session) =>
          !session.closed &&
          session.initiator === "extension" &&
          !session.appAttached,
      )
      .map(publicSession);
  }

  function wakePendingWaiters() {
    for (const waiter of [...pendingWaiters]) {
      try {
        waiter();
      } catch {
        /* waiter already finished */
      }
    }
  }

  function waitForPendingInternal(waitMs, attachAbort) {
    if (closed) return Promise.resolve([]);
    const immediate = pendingSessions();
    if (immediate.length || waitMs <= 0)
      return Promise.resolve(immediate);
    return new Promise((resolve) => {
      let done = false;
      let cleanupAbort = () => {};
      const cleanup = () => {
        clearTimeout(timer);
        pendingWaiters.delete(finish);
        cleanupAbort();
      };
      const finish = () => {
        if (done) return;
        done = true;
        cleanup();
        resolve(pendingSessions());
      };
      const timer = setTimeout(finish, waitMs);
      timer.unref?.();
      pendingWaiters.add(finish);
      if (attachAbort) cleanupAbort = attachAbort(finish) || (() => {});
    });
  }

  function touch(session) {
    session.updatedAt = now();
  }

  function wake(session) {
    for (const waiter of [...session.waiters]) {
      try {
        waiter();
      } catch {
        /* waiter already finished */
      }
    }
  }

  function eventsFor(session, role, since) {
    return session.events.filter(
      (event) => event.seq > since && event.from !== role,
    );
  }

  function waitForEventsInternal(session, role, since, waitMs, attachAbort) {
    const immediate = eventsFor(session, role, since);
    if (immediate.length || session.closed || waitMs <= 0)
      return Promise.resolve({
        events: immediate,
        cursor: session.lastSeq,
        closed: session.closed,
      });
    return new Promise((resolve) => {
      let finished = false;
      let cleanupAbort = () => {};
      const cleanup = () => {
        clearTimeout(timer);
        session.waiters.delete(waiter);
        cleanupAbort();
      };
      const finish = () => {
        if (finished) return;
        finished = true;
        cleanup();
        resolve({
          events: eventsFor(session, role, since),
          cursor: session.lastSeq,
          closed: session.closed,
        });
      };
      const waiter = () => finish();
      const timer = setTimeout(finish, waitMs);
      timer.unref?.();
      session.waiters.add(waiter);
      if (attachAbort) cleanupAbort = attachAbort(finish) || (() => {});
    });
  }

  function createSession(input = {}) {
    if (closed) throw bridgeError(410, "Ponte do editor encerrada.");
    if (
      input.initiator !== undefined &&
      !["app", "extension"].includes(input.initiator)
    )
      throw bridgeError(400, "Initiator inválido.");
    const initiator = input.initiator === "extension" ? "extension" : "app";
    const id = randomBytes(16).toString("hex");
    const token = randomBytes(24).toString("hex");
    const session = {
      id,
      token,
      initiator,
      themeId: typeof input.themeId === "string" ? input.themeId : null,
      name: typeof input.name === "string" ? input.name : null,
      request:
        input.request && typeof input.request === "object"
          ? input.request
          : null,
      snapshot:
        input.snapshot && typeof input.snapshot === "object"
          ? input.snapshot
          : null,
      createdAt: now(),
      updatedAt: now(),
      lastSeq: 0,
      events: [],
      waiters: new Set(),
      closed: false,
      appAttached: initiator === "app",
      extensionAttached: false,
      appLastSeenAt: initiator === "app" ? now() : null,
    };
    sessions.set(id, session);
    if (initiator === "extension") wakePendingWaiters();
    return publicSession(session);
  }

  function findSession(id) {
    const session = sessions.get(String(id ?? ""));
    if (!session) return null;
    return session;
  }

  function authorize(sessionRef) {
    const id = typeof sessionRef === "string" ? sessionRef : sessionRef?.id;
    const token =
      typeof sessionRef === "string" ? "" : String(sessionRef?.token ?? "");
    const session = findSession(id);
    if (!session)
      throw bridgeError(404, "Sessão não encontrada ou expirada.");
    if (!sameToken(session.token, token))
      throw bridgeError(403, "Token inválido.");
    return session;
  }

  function closeSessionInternal(session) {
    if (!session || session.closed) return;
    session.closed = true;
    session.updatedAt = now();
    wake(session);
    wakePendingWaiters();
  }

  const cleanupTimer = setInterval(() => {
    const current = now();
    for (const session of sessions.values()) {
      if (current - session.updatedAt > idleMs) {
        closeSessionInternal(session);
        sessions.delete(session.id);
      }
    }
  }, Math.min(60_000, Math.max(5_000, Math.floor(idleMs / 2))));
  cleanupTimer.unref?.();

  function getSnapshot(sessionRef) {
    const session = authorize(sessionRef);
    touch(session);
    session.extensionAttached = true;
    return {
      session: publicSession(session),
      snapshot: session.snapshot,
      appActive: isAppActive(session),
    };
  }

  function attach(sessionRef, role = "app") {
    const session = authorize(sessionRef);
    touch(session);
    if (role === "app") {
      if (session.appAttached)
        throw bridgeError(409, "Sessão já vinculada.", "already-attached");
      session.appAttached = true;
      session.appLastSeenAt = now();
    } else if (role === "extension") {
      session.extensionAttached = true;
    } else {
      throw bridgeError(400, "Papel inválido.");
    }
    return {
      attached: true,
      session: publicSession(session),
      snapshot: session.snapshot,
    };
  }

  function postEvent(sessionRef, input = {}) {
    const from =
      input.from === "extension"
        ? "extension"
        : input.from === "app"
          ? "app"
          : null;
    if (!from || typeof input.type !== "string" || !input.type.trim())
      throw bridgeError(
        400,
        "Evento inválido: informe from (app|extension) e type.",
      );
    const session = authorize(sessionRef);
    if (session.closed)
      throw bridgeError(410, "Sessão encerrada.");
    touch(session);
    const { from: _from, ...payload } = input;
    session.lastSeq += 1;
    const event = { seq: session.lastSeq, from, at: now(), ...payload };
    session.events.push(event);
    if (
      event.type === "created" &&
      event.snapshot &&
      typeof event.snapshot === "object"
    ) {
      session.snapshot = event.snapshot;
      if (typeof event.themeId === "string") session.themeId = event.themeId;
    } else if (typeof event.themeId === "string" && !session.themeId) {
      session.themeId = event.themeId;
    }
    if (from === "extension") session.extensionAttached = true;
    if (from === "app") session.appLastSeenAt = now();
    wake(session);
    return { ok: true, seq: event.seq };
  }

  async function waitForEvents(
    sessionRef,
    { role = "app", since = 0, waitMs = DEFAULT_WAIT_MS } = {},
    attachAbort,
  ) {
    const session = authorize(sessionRef);
    const from = role === "extension" ? "extension" : "app";
    const startSeq = Math.max(0, Number(since) || 0);
    const wait = clampWait(waitMs);
    touch(session);
    if (from === "extension") session.extensionAttached = true;
    else session.appLastSeenAt = now();
    const result = await waitForEventsInternal(
      session,
      from,
      startSeq,
      wait,
      attachAbort,
    );
    touch(session);
    if (from === "app") session.appLastSeenAt = now();
    return result;
  }

  async function waitForPending(waitMs = 0, attachAbort) {
    const wait = clampWait(waitMs, 0);
    return waitForPendingInternal(wait, attachAbort);
  }

  function close(sessionRef) {
    const session = authorize(sessionRef);
    closeSessionInternal(session);
    return { ok: true };
  }

  function sendJson(request, response, status, body, extra = {}) {
    const origin = String(request.headers.origin ?? "").trim();
    const cors =
      origin && LOOPBACK_ORIGIN.test(origin)
        ? {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Credentials": "true",
            Vary: "Origin",
          }
        : {};
    response.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...cors,
      ...extra,
    });
    response.end(JSON.stringify(body));
  }

  async function handleHttp(request, response, url) {
    const method = String(request.method ?? "GET").toUpperCase();
    const pathname = url.pathname;

    if (!requestIsLoopback(request)) {
      return sendJson(request, response, 403, {
        error: "A ponte do editor só aceita conexões locais (loopback).",
      });
    }

    const origin = String(request.headers.origin ?? "").trim();
    if (origin && !LOOPBACK_ORIGIN.test(origin)) {
      return sendJson(request, response, 403, {
        error: "Origem não permitida para a ponte do editor.",
      });
    }

    if (method === "OPTIONS") {
      const headers = {
        "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Max-Age": "600",
      };
      if (origin && LOOPBACK_ORIGIN.test(origin)) {
        headers["Access-Control-Allow-Origin"] = origin;
        headers["Access-Control-Allow-Credentials"] = "true";
        headers.Vary = "Origin";
      }
      response.writeHead(204, headers).end();
      return true;
    }

    if (pathname === "/api/editor/health" && method === "GET") {
      sendJson(request, response, 200, { ok: true, bridge: true });
      return true;
    }

    if (pathname === "/api/editor/pending" && method === "GET") {
      const waitMs = clampWait(url.searchParams.get("wait"), 0);
      const pending = await waitForPending(waitMs, (finish) => {
        response.once("close", finish);
        return () => response.off("close", finish);
      });
      if (!response.writableEnded && !response.headersSent)
        sendJson(request, response, 200, { sessions: pending });
      return true;
    }

    if (pathname === "/api/editor/sessions" && method === "POST") {
      const body = await readJsonBody(request);
      const session = createSession(body);
      sendJson(request, response, 201, { session });
      return true;
    }

    const match = /^\/api\/editor\/sessions\/([a-f0-9]+)(?:\/([a-z-]+))?$/.exec(
      pathname,
    );
    if (!match) {
      sendJson(request, response, 404, {
        error: "Rota do editor não encontrada.",
      });
      return true;
    }
    const [, id, action] = match;
    const ref = { id, token: tokenOf(request, url) };

    if (action === "snapshot" && method === "GET") {
      sendJson(request, response, 200, getSnapshot(ref));
      return true;
    }

    if (action === "attach" && method === "POST") {
      const body = await readJsonBody(request);
      sendJson(request, response, 200, attach(ref, body.role));
      return true;
    }

    if (action === "events" && method === "POST") {
      const body = await readJsonBody(request);
      sendJson(request, response, 200, postEvent(ref, body));
      return true;
    }

    if (action === "events" && method === "GET") {
      const role =
        url.searchParams.get("from") === "extension" ? "extension" : "app";
      const since = Math.max(0, Number(url.searchParams.get("since")) || 0);
      const waitMs = clampWait(url.searchParams.get("wait"), DEFAULT_WAIT_MS);
      const result = await waitForEvents(
        ref,
        { role, since, waitMs },
        (finish) => {
          response.once("close", finish);
          return () => response.off("close", finish);
        },
      );
      if (!response.writableEnded && !response.headersSent)
        sendJson(request, response, 200, result);
      return true;
    }

    if (
      (action === "close" && method === "POST") ||
      (!action && method === "DELETE")
    ) {
      sendJson(request, response, 200, close(ref));
      return true;
    }

    sendJson(request, response, 404, {
      error: "Rota do editor não encontrada.",
    });
    return true;
  }

  return {
    async onHttp(request, response, url) {
      if (
        closed ||
        !url ||
        !(
          url.pathname === "/api/editor" ||
          url.pathname.startsWith("/api/editor/")
        )
      )
        return false;
      try {
        await handleHttp(request, response, url);
      } catch (error) {
        if (!response.headersSent) {
          sendJson(request, response, error?.status || 500, {
            error: error?.message || "Erro na ponte do editor.",
            ...(error?.code ? { code: error.code } : {}),
          });
        } else if (!response.writableEnded) {
          response.end();
        }
        if (error?.status !== 413 && error?.status !== 400) {
          log?.error?.("editor", error?.message || String(error));
        }
      }
      return true;
    },
    createSession,
    getSnapshot,
    attach,
    postEvent,
    waitForEvents,
    waitForPending,
    listPending: pendingSessions,
    close,
    closeAll() {
      if (closed) return;
      closed = true;
      clearInterval(cleanupTimer);
      for (const session of sessions.values()) closeSessionInternal(session);
      for (const waiter of [...pendingWaiters]) {
        try {
          waiter();
        } catch {
          /* ignore */
        }
      }
      pendingWaiters.clear();
      sessions.clear();
    },
  };
}

function sendServerJson(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
}

/**
 * Starts a loopback HTTP listener for the VS Code extension. The app renderer
 * uses IPC directly; this listener is only the extension's transport.
 */
export function startEditorBridgeServer(
  bridge,
  {
    host = "127.0.0.1",
    port = DEFAULT_EDITOR_BRIDGE_PORT,
    fallbackPorts = 10,
    log = null,
  } = {},
) {
  const onRequest = (request, response) => {
    let url;
    try {
      url = new URL(request.url ?? "/", `http://${host}`);
    } catch {
      sendServerJson(response, 400, { error: "URL inválida." });
      return;
    }
    void bridge
      .onHttp(request, response, url)
      .then((handled) => {
        if (!handled && !response.writableEnded) {
          sendServerJson(response, 404, {
            error: "Rota do editor não encontrada.",
          });
        }
      })
      .catch((error) => {
        if (!response.headersSent) {
          sendServerJson(response, 500, {
            error: error?.message || "Erro na ponte do editor.",
          });
        } else if (!response.writableEnded) {
          response.end();
        }
      });
  };

  const listenAt = (candidate) =>
    new Promise((resolve, reject) => {
      const server = createServer(onRequest);
      const onError = (error) => {
        server.removeListener("listening", onListening);
        reject(error);
      };
      const onListening = () => {
        server.removeListener("error", onError);
        const address = server.address();
        const actualPort =
          typeof address === "object" && address ? address.port : candidate;
        resolve({ server, port: actualPort });
      };
      server.once("error", onError);
      server.once("listening", onListening);
      server.listen(candidate, host);
    });

  const firstPort = Number(port);
  const basePort =
    Number.isInteger(firstPort) && firstPort >= 0
      ? firstPort
      : DEFAULT_EDITOR_BRIDGE_PORT;
  const attempts =
    basePort === 0
      ? [0]
      : Array.from(
          { length: Math.max(1, Number(fallbackPorts) || 1) },
          (_, index) => basePort + index,
        );

  return (async () => {
    let lastError = null;
    for (const candidate of attempts) {
      try {
        const { server, port: boundPort } = await listenAt(candidate);
        return {
          server,
          port: boundPort,
          url: `http://127.0.0.1:${boundPort}`,
          close: () =>
            new Promise((resolve) => {
              let done = false;
              const finish = () => {
                if (done) return;
                done = true;
                resolve();
              };
              server.close(finish);
              server.closeAllConnections?.();
              setTimeout(finish, 500).unref?.();
            }),
        };
      } catch (error) {
        lastError = error;
        if (error?.code !== "EADDRINUSE") throw error;
        if (log) log(`editor bridge port ${candidate} busy, trying next`);
      }
    }
    throw lastError ?? new Error("Não foi possível abrir a ponte do editor.");
  })();
}
