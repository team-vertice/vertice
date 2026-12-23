"use strict";

const { randomUUID } = require("node:crypto");

// The Electron main process owns the local theme-editing bridge. It prefers
// port 8096 and falls forward to the next ports when one is already in use.
const DEFAULT_SERVER_CANDIDATES = Array.from(
  { length: 10 },
  (_, index) => `http://127.0.0.1:${8096 + index}`,
);

function normalizeBase(url) {
  return String(url ?? "").trim().replace(/\/+$/, "");
}

async function probeServer(base, fetchImpl = fetch, timeoutMs = 1500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${normalizeBase(base)}/api/editor/health`, {
      signal: controller.signal,
    });
    if (!response.ok) return false;
    const body = await response.json().catch(() => ({}));
    return Boolean(body?.bridge);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveServerUrl({
  configured,
  remembered,
  candidates = DEFAULT_SERVER_CANDIDATES,
  fetchImpl = fetch,
} = {}) {
  const list = [];
  for (const value of [remembered, configured, ...candidates]) {
    const base = normalizeBase(value);
    if (base && !list.includes(base)) list.push(base);
  }
  for (const base of list) {
    if (await probeServer(base, fetchImpl)) return base;
  }
  return null;
}

async function createBridgeSession(server, input, fetchImpl = fetch) {
  const response = await fetchImpl(`${normalizeBase(server)}/api/editor/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body?.session)
    throw new Error(body?.error || `HTTP ${response.status}`);
  return body.session;
}

function sleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(finish, ms);
    function finish() {
      clearTimeout(timer);
      signal?.removeEventListener("abort", finish);
      resolve();
    }
    signal?.addEventListener("abort", finish, { once: true });
  });
}

class BridgeClient {
  constructor({
    server,
    sessionId,
    token,
    fetchImpl = fetch,
    pollWaitMs = 20000,
  }) {
    this.server = normalizeBase(server);
    this.sessionId = sessionId;
    this.token = token;
    this.fetchImpl = fetchImpl;
    this.pollWaitMs = pollWaitMs;
    this.cursor = 0;
    this.started = false;
    this.stopped = false;
    this.controllers = new Set();
    this.waiters = new Map();
    this.listeners = new Set();
    this.closedResolvers = new Set();
  }

  url(path, params = {}) {
    const query = new URLSearchParams({ token: this.token, ...params });
    return `${this.server}/api/editor/sessions/${encodeURIComponent(this.sessionId)}${path}?${query.toString()}`;
  }

  async snapshot() {
    const response = await this.fetchImpl(this.url("/snapshot"), {
      headers: { Accept: "application/json" },
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok)
      throw new Error(body?.error || `HTTP ${response.status}`);
    return body;
  }

  async postEvent(payload, { from = "extension" } = {}) {
    const response = await this.fetchImpl(this.url("/events"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from, ...payload }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok && response.status !== 410)
      throw new Error(body?.error || `HTTP ${response.status}`);
    if (response.status === 410) this.markStopped();
    return body;
  }

  async attach(role = "extension") {
    const response = await this.fetchImpl(this.url("/attach"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok)
      throw new Error(body?.error || `HTTP ${response.status}`);
    return body;
  }

  async close() {
    this.markStopped();
    try {
      await this.fetchImpl(this.url("/close"), { method: "POST" });
    } catch {
      /* already gone */
    }
  }

  onEvent(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  stop() {
    this.markStopped();
  }

  markStopped() {
    if (this.stopped) return;
    this.stopped = true;
    this.started = false;
    for (const controller of this.controllers) {
      try {
        controller.abort();
      } catch {
        /* already aborted */
      }
    }
    this.controllers.clear();
    const error = new Error("Sessão do editor encerrada.");
    for (const waiter of this.waiters.values()) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
    this.waiters.clear();
    for (const resolve of this.closedResolvers) resolve();
    this.closedResolvers.clear();
  }

  start() {
    if (this.started || this.stopped) return;
    this.started = true;
    void this.pollLoop();
  }

  async pollLoop() {
    while (this.started && !this.stopped) {
      const controller = new AbortController();
      this.controllers.add(controller);
      try {
        const response = await this.fetchImpl(
          this.url("/events", {
            from: "extension",
            since: String(this.cursor),
            wait: String(this.pollWaitMs),
          }),
          { signal: controller.signal },
        );
        const body = await response.json().catch(() => ({}));
        this.controllers.delete(controller);
        if (!this.started || this.stopped) break;
        if (!response.ok) {
          if (response.status === 404 || response.status === 410) {
            this.stopped = true;
            break;
          }
          await sleep(700);
          continue;
        }
        const events = Array.isArray(body.events) ? body.events : [];
        if (typeof body.cursor === "number" && body.cursor > this.cursor)
          this.cursor = body.cursor;
        for (const event of events) this.dispatch(event);
        if (body.closed) {
          this.stopped = true;
          break;
        }
      } catch {
        this.controllers.delete(controller);
        if (!this.started || this.stopped) break;
        await sleep(700);
      }
    }
    this.started = false;
    for (const resolve of this.closedResolvers) resolve();
    this.closedResolvers.clear();
  }

  dispatch(event) {
    if (!event || typeof event !== "object") return;
    if (event.requestId && this.waiters.has(event.requestId)) {
      const waiter = this.waiters.get(event.requestId);
      this.waiters.delete(event.requestId);
      clearTimeout(waiter.timer);
      waiter.resolve(event);
    }
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        /* listener errors must not stop polling */
      }
    }
  }

  request(type, payload = {}, timeoutMs = 20000) {
    if (this.stopped) return Promise.reject(new Error("Sessão encerrada."));
    const requestId = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters.delete(requestId);
        reject(new Error(`Tempo esgotado aguardando ${type}:result.`));
      }, timeoutMs);
      this.waiters.set(requestId, { resolve, reject, timer });
      this.postEvent({ type, requestId, ...payload }).catch((error) => {
        const waiter = this.waiters.get(requestId);
        if (!waiter) return;
        this.waiters.delete(requestId);
        clearTimeout(waiter.timer);
        reject(error);
      });
    });
  }

  waitForEvent(predicate, timeoutMs = 30000) {
    return new Promise((resolve, reject) => {
      let remove = () => {};
      const cleanup = () => {
        clearTimeout(timer);
        remove();
        this.closedResolvers.delete(onClosed);
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error("Tempo esgotado aguardando resposta do Vértice."));
      }, timeoutMs);
      const onClosed = () => {
        cleanup();
        reject(new Error("Sessão do editor encerrada antes da resposta."));
      };
      remove = this.onEvent((event) => {
        let matches = false;
        try {
          matches = predicate(event);
        } catch {
          matches = false;
        }
        if (!matches) return;
        cleanup();
        resolve(event);
      });
      this.closedResolvers.add(onClosed);
      if (this.stopped) onClosed();
    });
  }
}

module.exports = {
  DEFAULT_SERVER_CANDIDATES,
  normalizeBase,
  probeServer,
  resolveServerUrl,
  createBridgeSession,
  BridgeClient,
};
