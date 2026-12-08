// One-time authorization codes issued by the official server.
//
// The browser window that holds the official session receives only a code.
// The community server redeems that code together with the PKCE verifier it
// kept for itself. Codes are single-use and short-lived; the official access
// token never leaves the official origin.
import { createHash, randomBytes } from "node:crypto";

const base64url = (value) => Buffer.from(value).toString("base64url");

export class CentralAuthorizeError extends Error {
  constructor(message, reason = "invalid") {
    super(message);
    this.reason = reason;
  }
}

export function createCentralAuthorize({
  ttlMs = 2 * 60 * 1000,
  now = Date.now,
} = {}) {
  const codes = new Map();

  function cleanup() {
    const current = now();
    for (const [code, item] of codes)
      if (item.expiresAt <= current) codes.delete(code);
  }

  /**
   * Issues a code bound to the target community and to a PKCE challenge. The
   * `origin` is recorded for auditing and for the window's postMessage target.
   */
  function authorize({
    target,
    subject,
    username,
    name,
    picture = null,
    challenge,
    origin,
    serverName = null,
  }) {
    cleanup();
    if (!/^srv_[0-9A-Z]{10}$/.test(String(target ?? "")))
      throw new CentralAuthorizeError("Invalid target server.", "target");
    if (!/^[A-Za-z0-9_-]{43}$/.test(String(challenge ?? "")))
      throw new CentralAuthorizeError("Invalid link challenge.", "challenge");
    if (!subject) throw new CentralAuthorizeError("Invalid account.", "subject");
    if (!username) throw new CentralAuthorizeError("Invalid account.", "subject");
    let originUrl;
    try {
      originUrl = new URL(String(origin ?? ""));
    } catch {
      throw new CentralAuthorizeError("Invalid origin.", "origin");
    }
    if (originUrl.protocol !== "http:" && originUrl.protocol !== "https:")
      throw new CentralAuthorizeError("Invalid origin.", "origin");
    const code = base64url(randomBytes(32));
    const expiresAt = now() + ttlMs;
    codes.set(code, {
      target: String(target),
      subject: String(subject),
      username: String(username),
      name: String(name ?? username),
      picture: picture ? String(picture) : null,
      challenge: String(challenge),
      origin: originUrl.origin,
      serverName: serverName ? String(serverName).slice(0, 80) : null,
      expiresAt,
    });
    return { code, expiresAt };
  }

  /**
   * Consumes a code. The code is removed before the verifier is checked, so a
   * wrong attempt burns it instead of allowing guesses.
   */
  function redeem({ code, verifier, target }) {
    cleanup();
    const key = String(code ?? "");
    const item = codes.get(key);
    if (!item)
      throw new CentralAuthorizeError(
        "This link code is invalid or expired.",
        "expired",
      );
    codes.delete(key);
    if (item.target !== String(target ?? ""))
      throw new CentralAuthorizeError(
        "This link code belongs to another server.",
        "audience",
      );
    const expected = base64url(
      createHash("sha256").update(String(verifier ?? "")).digest(),
    );
    if (expected !== item.challenge)
      throw new CentralAuthorizeError(
        "The link verifier does not match.",
        "verifier",
      );
    return {
      target: item.target,
      subject: item.subject,
      username: item.username,
      name: item.name,
      picture: item.picture,
      origin: item.origin,
      serverName: item.serverName,
    };
  }

  return { authorize, redeem, size: () => codes.size };
}
