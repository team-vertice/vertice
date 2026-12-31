// Local VPN room addresses: `fingerprint[-port].nuuvia.vpn`. Kept in a small
// module so the shell/main process and the tests share the same parser.
export const VPN_ADDRESS =
  /^([0-9a-f]{16})(?:-(\d{1,5}))?\.nuuvia\.vpn$/i;

export function parseVpnAddress(raw) {
  const text = String(raw ?? "")
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")
    .replace(/^vpn:/i, "")
    .split(/[/?#]/)[0]
    .toLowerCase();
  const match = VPN_ADDRESS.exec(text);
  if (!match) return null;
  const port = match[2] ? Number(match[2]) : 8081;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return { address: text, tag: match[1], port };
}

export function vpnId(address) {
  return `vpn:${address}`;
}

/**
 * Stable default loopback port for a VPN server entry. The actual port is
 * saved in the config after the first connection, but deriving a value in a
 * fixed non-ephemeral range makes the first page origin deterministic and
 * avoids collisions with outgoing ports.
 */
export function vpnTunnelPort(address) {
  const parsed = parseVpnAddress(address);
  const key = parsed?.address ?? String(address ?? "").trim().toLowerCase();
  let hash = 0;
  for (const char of key)
    hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return 20000 + (hash % 10000);
}

export function isVpnId(value) {
  return (
    typeof value === "string" &&
    value.startsWith("vpn:") &&
    Boolean(parseVpnAddress(value.slice(4)))
  );
}

/** Builds the server-rail entry stored for a `.nuuvia.vpn` address. */
export function vpnEntry(
  rawAddress,
  rawName = "",
  rawPassword = "",
  now = Date.now,
) {
  const parsed = parseVpnAddress(rawAddress);
  if (!parsed) return null;
  return {
    kind: "vpn",
    id: vpnId(parsed.address),
    url: parsed.address,
    vpnAddress: parsed.address,
    name: String(rawName ?? "").trim().slice(0, 40) || parsed.address,
    vpnPassword: String(rawPassword ?? "").slice(0, 128),
    addedAt: now(),
  };
}
