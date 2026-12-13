// Pending central-link requests on the community server.
//
// The community never sees the official password or the official access
// token. It creates a PKCE verifier, keeps it here and sends only the
// challenge to the official server. The official window returns an
// authorization code to the opener; the community redeems it with the
// verifier. The state is single-use and expires quickly.
import { createHash, randomBytes } from "node:crypto";

const base64url = (value) => Buffer.from(value).toString("base64url");

export function createCentralFlow({
  ttlMs = 5 * 60 * 1000,
  now = Date.now,
} = {}) {
  const pending = new Map();

  function cleanup() {
    const current = now();
    for (const [state, item] of pending)
      if (item.expiresAt <= current) pending.delete(state);
  }

  /**
   * Starts a link/login request. `accountId` is present for link mode (the
   * local account that will receive the identity) and null for login.
   */
  function start({
    accountId = null,
    centralUrl,
    serverId,
    serverOrigin,
    serverName = null,
    lang = "pt",
    mode = accountId ? "link" : "login",
  }) {
    cleanup();
    const cleanMode = mode === "link" ? "link" : "login";
    const state = base64url(randomBytes(24));
    const verifier = base64url(randomBytes(32));
    const challenge = base64url(
      createHash("sha256").update(verifier).digest(),
    );
    const expiresAt = now() + ttlMs;
    const url = new URL("/central", centralUrl);
    url.searchParams.set("target", serverId);
    url.searchParams.set("origin", serverOrigin);
    if (serverName) url.searchParams.set("name", serverName);
    url.searchParams.set("state", state);
    url.searchParams.set("challenge", challenge);
    url.searchParams.set("lang", lang);
    url.searchParams.set("mode", cleanMode);
    pending.set(state, {
      state,
      verifier,
      accountId,
      centralUrl,
      serverId,
      serverOrigin,
      serverName,
      lang,
      mode: cleanMode,
      expiresAt,
    });
    return { state, url: url.href, expiresAt };
  }

  /**
   * Reads and removes a pending request. Removing before the network calls is
   * intentional: a state can only be used once even if the exchange fails.
   */
  function take(state) {
    cleanup();
    const key = String(state ?? "");
    const item = pending.get(key);
    if (!item) return null;
    pending.delete(key);
    return item;
  }

  return { start, take, size: () => pending.size };
}
