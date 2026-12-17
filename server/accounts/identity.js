// Display name (the "nick") and the deadline for changing the username. Pure module: it does
// not know database, WebSocket or HTTP — that is what the rule tests exercise without climbing
// anything.
//
// The background rule: `usuario` is the login (lowercase, no space, used to sign in) and
// `exibicao` is the name others see — in chat, in the list of who is in the channel and
// mentions `@`. Both are unique, each in its own space, so that an `@nome` never points to
// two people.
import { MAX_DISPLAY_NAME } from "../../shared/identity.js";

export { MAX_DISPLAY_NAME };
export const MIN_DISPLAY_NAME = 2;
export const DEFAULT_DAYS_TO_CHANGE_USERNAME = 30;

const ONE_DAY = 86_400_000;
// Letters (with accent), numbers, space, period, hyphen and underscore. No emoji: it breaks
// `@` autocomplete and name clipping in chat.
const ALLOWED = /^[\p{L}\p{N}][\p{L}\p{N} ._-]*[\p{L}\p{N}]$/u;

/**
 * Leaves the name ready to save — no controls, no duplicate space — or
 * returns `null` if it does not fit. `null` instead of an exception so this module
 * does not depend on `AccountError` (which lives in the service).
 */
export function cleanDisplayName(raw) {
  const text = String(raw ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_DISPLAY_NAME);
  if (text.length < MIN_DISPLAY_NAME) return null;
  if (!ALLOWED.test(text)) return null;
  return text;
}

/**
 * Comparison key: `Marina` and `marina` are the same name.
 */
export const displayNameKey = (text) => String(text ?? "").toLowerCase();

/**
 * What the client shows: the nickname when it exists, otherwise the login.
 */
export const displayNameOf = (account) =>
  String(account?.exibicao ?? "").trim() || String(account?.usuario ?? "");

/**
 * When the username can be changed again. `null` = can now.
 * The countdown starts with the last change: those who have never changed it can choose
 * the name once, without waiting — making mistakes when registering does not become a
 * 30-day sentence.
 */
export function nextUsernameChange(
  account,
  { days = DEFAULT_DAYS_TO_CHANGE_USERNAME, now = Date.now() } = {},
) {
  if (!account || days <= 0) return null;
  const base = Number(account.usuario_trocado_em ?? 0) || 0;
  if (!base) return null;
  const next = base + days * ONE_DAY;
  return next > now ? next : null;
}

/**
 * Days (rounded up) until the next change; 0 when you can.
 */
export function daysUntil(nextAt, now = Date.now()) {
  if (!nextAt) return 0;
  return Math.max(0, Math.ceil((nextAt - now) / ONE_DAY));
}
