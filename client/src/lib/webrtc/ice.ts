/**
 * `RTCPeerConnection` refuses the whole list when a TURN URL has no
 * `username`/`credential`; it throws before any connection is attempted.
 * Drop those entries instead of losing the call, and keep a STUN fallback.
 */
const TURN = /^turns?:/i;
const STUN = /^stuns?:/i;
const MAX_STUN_URLS = 2;
const MAX_TURN_URLS = 2;

function preferredTurn(url: string): number {
  const value = url.toLowerCase();
  if (/^turn:/.test(value) && value.includes("transport=udp") && value.includes(":3478"))
    return 0;
  if (/^turns:/.test(value) && value.includes("transport=tcp") && value.includes(":443"))
    return 1;
  if (/^turn:/.test(value) && value.includes("transport=udp") && value.includes(":443"))
    return 2;
  if (/^turns:/.test(value) && value.includes("transport=tcp") && value.includes(":5349"))
    return 3;
  if (/^turn:/.test(value) && value.includes("transport=tcp") && value.includes(":443"))
    return 4;
  return 5;
}

function limitUrls(urls: string[]): string[] {
  const unique = [...new Set(urls)];
  const stun = unique.filter((url) => STUN.test(url)).slice(0, MAX_STUN_URLS);
  const turn = unique
    .filter((url) => TURN.test(url))
    .sort((a, b) => preferredTurn(a) - preferredTurn(b))
    .slice(0, MAX_TURN_URLS);
  const other = unique.filter((url) => !STUN.test(url) && !TURN.test(url));
  return [...stun, ...turn, ...other];
}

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
    const limited = limitUrls(unique);
    if (!limited.length) continue;
    valid.push({ ...server, urls: limited });
  }

  return valid.length
    ? valid
    : [{ urls: ["stun:stun.l.google.com:19302"] }];
}
