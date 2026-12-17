import { serverHttpAddress } from "@/lib/signaling/client";

export interface ServerIdentityDocument {
  version: 1;
  server_id: string;
  name: string;
  official: boolean;
  url: string | null;
  public_key: string;
  fingerprint: string;
  key_history: string[];
  issued_at: number;
  signature: string;
}

const cache = new Map<string, Promise<ServerIdentityDocument | null>>();

function baseOf(base?: string): string {
  const value = base ?? serverHttpAddress();
  return value.replace(/\/$/, "");
}

/**
 * Public, signed identity of the server. It is safe to cache for the duration
 * of the page: the fingerprint is the trust anchor, not the URL.
 */
export function fetchServerIdentity(
  base?: string,
): Promise<ServerIdentityDocument | null> {
  const key = baseOf(base);
  const existing = cache.get(key);
  if (existing) return existing;
  const request = fetch(`${key}/.well-known/vertice-server`, {
    headers: { Accept: "application/json" },
    cache: "no-store",
  })
    .then(async (response) => {
      if (!response.ok) return null;
      const body = (await response.json()) as Partial<ServerIdentityDocument>;
      if (
        typeof body.server_id !== "string" ||
        typeof body.fingerprint !== "string" ||
        typeof body.public_key !== "string" ||
        typeof body.signature !== "string"
      )
        return null;
      return body as ServerIdentityDocument;
    })
    .catch(() => null);
  cache.set(key, request);
  return request;
}

/**
 * True when the current server is the official server of this build. The
 * caller still decides what to do in local mode; there is no remote server to
 * ask, and the official catalog is useful there.
 */
export async function isOfficialServer(base?: string): Promise<boolean> {
  const document = await fetchServerIdentity(base);
  return document?.official === true;
}

export function clearServerIdentityCache(): void {
  cache.clear();
}
