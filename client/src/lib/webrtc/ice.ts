/**
 * `RTCPeerConnection` refuses the whole list when a TURN URL has no
 * `username`/`credential`; it throws before any connection is attempted.
 * Drop those entries instead of losing the call, and keep a STUN fallback.
 */
export function usableIceServers(
  servers: RTCIceServer[] | null | undefined,
): RTCIceServer[] {
  const valid: RTCIceServer[] = [];
  const seen = new Set<string>();

  for (const server of servers ?? []) {
    const urls = ([] as string[])
      .concat(server.urls ?? [])
      .map((url) => String(url).trim())
      .filter(Boolean);
    if (!urls.length) continue;

    const hasTurn = urls.some((url) => /^turns?:/i.test(url));
    if (hasTurn && (!server.username || !server.credential)) continue;

    const unique = urls.filter((url) => {
      if (seen.has(url)) return false;
      seen.add(url);
      return true;
    });
    if (!unique.length) continue;
    valid.push({ ...server, urls: unique });
  }

  return valid.length
    ? valid
    : [{ urls: ["stun:stun.l.google.com:19302"] }];
}
