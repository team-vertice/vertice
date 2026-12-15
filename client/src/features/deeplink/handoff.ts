/**
 * Link the browser hands to the installed desktop app. It carries the current
 * server origin (including a non-default port) and the room code.
 *
 * The desktop parser accepts the `https::host/room` and `http::host/room`
 * variants; using the scheme explicitly keeps local/plain-HTTP servers working.
 */
export function desktopHandoffLink(
  source: Pick<Location, "protocol" | "host">,
  room: string,
): string {
  const server = `${source.protocol}//${source.host}`;
  return `vertice://join?server=${encodeURIComponent(server)}&sala=${encodeURIComponent(room.toUpperCase())}`;
}

/**
 * Room invitation copied from the header. With a local VPN active (or while
 * viewing a VPN server), use the `vertice://<vpn>/<room>` short link so the
 * recipient opens the app directly on the host through the mesh.
 */
export function roomInviteLink(
  source: Pick<Location, "protocol" | "host">,
  room: string,
  options: { vpnRoom?: string | null; vpnPassword?: string | null } = {},
): string {
  const code = encodeURIComponent(room.toUpperCase());
  const host =
    String(options?.vpnRoom ?? "")
      .trim()
      .replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")
      .replace(/^vpn:/i, "")
      .split(/[/?#]/)[0] ?? "";
  const rawVpn = host.toLowerCase();
  const vpn = /^[0-9a-f]{16}(?:-\d{1,5})?\.nuuvia\.vpn$/i.test(rawVpn)
    ? rawVpn
    : "";
  if (vpn) {
    const password = String(options?.vpnPassword ?? "");
    const query = password
      ? `?senha=${encodeURIComponent(password)}`
      : "";
    return `vertice://${vpn}/${code}${query}`;
  }
  return `${source.protocol}//${source.host}/?sala=${code}`;
}
