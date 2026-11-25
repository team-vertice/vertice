// What survives reloading the page in published mode: just the refresh token.
// The access JWT remains in memory (15 min) and is renewed with each use.
import { STORAGE } from "@/config";

interface SavedSession {
  refresh: string;
  /** Persisted key kept in Portuguese for compatibility with saved sessions. */
  expiraEm: number;
}

export function saveRefresh(refresh?: string, expiresAt?: number): void {
  if (!refresh || !expiresAt) return;
  try {
    localStorage.setItem(
      STORAGE.session,
      JSON.stringify({ refresh, expiraEm: expiresAt }),
    );
  } catch {
    /*
     * private mode: valid only in this session
     */
  }
}

export function readRefresh(): SavedSession | null {
  try {
    const raw = JSON.parse(
      localStorage.getItem(STORAGE.session) ?? "null",
    ) as Partial<SavedSession> | null;
    if (
      raw &&
      typeof raw.refresh === "string" &&
      typeof raw.expiraEm === "number" &&
      raw.expiraEm > Date.now()
    )
      return { refresh: raw.refresh, expiraEm: raw.expiraEm };
  } catch {
    /*
     * spoiled: as if there were none
     */
  }
  return null;
}

export function forgetRefresh(): void {
  try {
    localStorage.removeItem(STORAGE.session);
  } catch {
    /*
     * no storage
     */
  }
}

/**
 * Schedule renewal at 80% of validity; return how to cancel.
 */
export function scheduleRenewal(
  expiresAt: number,
  renew: () => void,
): () => void {
  const remaining = Math.max(0, expiresAt - Date.now());
  const id = window.setTimeout(renew, Math.max(1_000, remaining * 0.8));
  return () => window.clearTimeout(id);
}

/**
 * Google nonce: the server stores exactly this single-use value.
 */
export function newNonce(): string {
  const random = globalThis.crypto?.randomUUID?.();
  if (random) return random.replace(/-/g, "");
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
}
