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
