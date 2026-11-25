import { STORAGE } from "@/config";

/**
 * Normalizes what the person typed into an http(s) origin: adds the scheme
 * when it is missing, removes the trailing slash and refuses anything that is
 * not an HTTP server.
 */
export function normalizeServerUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text)
    ? text
    : `https://${text}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function savedServer(): string | null {
  try {
    return localStorage.getItem(STORAGE.server);
  } catch {
    return null;
  }
}

export function defaultServer(): string {
  return import.meta.env.VITE_SERVIDOR ?? "";
}

export function saveServer(address: string): void {
  try {
    localStorage.setItem(STORAGE.server, address);
    // A session belongs to the server that issued it.
    localStorage.removeItem(STORAGE.session);
  } catch {
    // Private mode: the app still works for this launch, it just forgets later.
  }
}

export function forgetServer(): void {
  try {
    localStorage.removeItem(STORAGE.server);
    localStorage.removeItem(STORAGE.session);
  } catch {
    // Nothing to forget.
  }
}

export type ServerCheckResult = "ok" | "invalid" | "timeout";

/**
 * The first message of a Vértice server is the "vertice" handshake. It is the
 * same proof the signaling client uses, so a random web server is rejected.
 */
export function verifyVerticeServer(
  address: string,
  timeoutMs = 8000,
): Promise<ServerCheckResult> {
  if (typeof WebSocket === "undefined") return Promise.resolve("invalid");
  return new Promise((resolve) => {
    let socket: WebSocket;
    let finished = false;
    const finish = (result: ServerCheckResult) => {
      if (finished) return;
      finished = true;
      clearTimeout(deadline);
      try {
        socket?.close();
      } catch {
        // already closed
      }
      resolve(result);
    };
    const deadline = setTimeout(() => finish("timeout"), timeoutMs);
    try {
      socket = new WebSocket(address.replace(/^http/, "ws"));
    } catch {
      finish("invalid");
      return;
    }
    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(String(event.data)) as { type?: string };
        if (message.type === "vertice") finish("ok");
      } catch {
        // Not the handshake; wait for the next message.
      }
    };
    socket.onerror = () => finish("invalid");
    socket.onclose = () => finish("invalid");
  });
}
