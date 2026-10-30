// Signed download URLs. `<img>` and `<audio>` do not send a header authentication, and putting
// the session token on URL would spread it across logs and would tie to a connection that
// changes with each fall. The subscription is only valid for one file, until a deadline, and
// whoever receives it is whoever was in the room.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export function createSigner({ secret = randomBytes(32), now = Date.now } = {}) {
  const calculate = (id, expiresAt) =>
    createHmac("sha256", secret).update(`${id}.${expiresAt}`).digest("hex");

  return {
    sign(id, validityMs) {
      const expiresAt = now() + validityMs;
      return { exp: String(expiresAt), sig: calculate(id, expiresAt) };
    },
    verify(id, exp, sig) {
      const expiresAt = Number(exp);
      if (!Number.isFinite(expiresAt) || expiresAt < now()) return false;
      const expected = Buffer.from(calculate(id, expiresAt));
      const received = Buffer.from(String(sig ?? ""));
      return expected.length === received.length && timingSafeEqual(expected, received);
    },
  };
}
