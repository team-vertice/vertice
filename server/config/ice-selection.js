// Keeps the ICE list small. Cloudflare returns the same TURN server on several
// transports; making the browser allocate and check all of them on every peer
// connection is unnecessary in most networks. Two transports are enough:
// UDP for the common case and TLS/TCP on 443 for restrictive networks.
const TURN = /^turns?:/i;
const STUN = /^stuns?:/i;

function preferredTurn(url) {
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

function positiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Limits per entry, preserving credentials. STUN stays cheap; TURN is sorted
 * so the first working transport is usually on the fast path.
 */
export function optimizeIceServers(
  servers,
  {
    maxStun = positiveInteger(process.env.ICE_MAX_STUN_URLS, 2),
    maxTurn = positiveInteger(process.env.ICE_MAX_TURN_URLS, 2),
  } = {},
) {
  const result = [];
  for (const server of servers ?? []) {
    const urls = [
      ...new Set(
        []
          .concat(server?.urls ?? [])
          .map((url) => String(url).trim())
          .filter(Boolean),
      ),
    ];
    const stun = urls.filter((url) => STUN.test(url)).slice(0, maxStun);
    const turn = urls
      .filter((url) => TURN.test(url))
      .sort((a, b) => preferredTurn(a) - preferredTurn(b))
      .slice(0, maxTurn);
    const other = urls.filter((url) => !STUN.test(url) && !TURN.test(url));
    const selected = [...stun, ...turn, ...other];
    if (selected.length) result.push({ ...server, urls: selected });
  }
  return result;
}
