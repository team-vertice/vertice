// Parse the links the operating system hands to the desktop app.
//
// Preferred form:
//   vertice://join?server=https%3A%2F%2Fnomedoservidor.com&sala=CODIGO
// Short form:
//   vertice://nomedoservidor.com/CODIGO
//   vertice://nomedoservidor.com:8081/CODIGO?http=1
// Tolerant forms:
//   vertice://http/nomedoservidor.com/CODIGO
//   vertice://http::nomedoservidor.com/CODIGO

const ROOM = /^[a-z0-9]{1,16}$/i;

function normalizeServer(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text) && !/^https?:\/\//i.test(text))
    return null;
  const withScheme = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname || url.username || url.password) return null;
    return `${url.origin}${url.pathname.replace(/\/$/, "")}`;
  } catch {
    return null;
  }
}

function normalizeRoom(raw) {
  const code = String(raw ?? "").trim().toUpperCase();
  return ROOM.test(code) ? code : null;
}

function fromQuery(url) {
  const params = url.searchParams;
  const server =
    normalizeServer(params.get("server")) ??
    normalizeServer(params.get("url")) ??
    normalizeServer(params.get("host"));
  const room = normalizeRoom(
    params.get("sala") ??
      params.get("room") ??
      params.get("codigo") ??
      params.get("code"),
  );
  if (server) return { server, room };
  return null;
}

function fromSchemeHost(url) {
  // vertice://http/servidor.com/SALA
  if (url.hostname !== "http" && url.hostname !== "https") return null;
  const parts = url.pathname.split("/").filter(Boolean);
  const host = parts.shift();
  if (!host) return null;
  const server = normalizeServer(`${url.hostname}://${host}`);
  return server ? { server, room: normalizeRoom(parts[0]) } : null;
}

function fromRawScheme(raw) {
  // vertice://http::servidor.com/SALA or vertice://http://servidor.com/SALA
  const withoutScheme = raw.replace(/^vertice:\/\//i, "");
  const match = /^(https?):{1,2}\/*(.+)$/i.exec(withoutScheme);
  if (!match) return null;
  const [, scheme, rest] = match;
  const [hostAndPort, ...roomParts] = rest.split(/[/?#]/);
  if (!hostAndPort) return null;
  const server = normalizeServer(`${scheme}://${hostAndPort}`);
  return server ? { server, room: normalizeRoom(roomParts[0]) } : null;
}

function fromShortHost(url) {
  // vertice://servidor.com/SALA (https by default; ?http=1 for plain HTTP)
  if (!url.hostname || url.hostname === "join") return null;
  const scheme =
    url.searchParams.get("http") === "1" ||
    url.searchParams.get("insecure") === "1"
      ? "http"
      : "https";
  const server = normalizeServer(`${scheme}://${url.host}`);
  if (!server) return null;
  const parts = url.pathname.split("/").filter(Boolean);
  return { server, room: normalizeRoom(parts[0]) };
}

export function parseVerticeLink(raw) {
  const text = String(raw ?? "").trim();
  if (!/^vertice:\/\//i.test(text)) return null;

  let url;
  try {
    url = new URL(text);
  } catch {
    return fromRawScheme(text);
  }
  if (url.username || url.password) return null;

  let link;
  if (url.hostname === "join") link = fromQuery(url);
  else if (url.hostname === "http" || url.hostname === "https")
    link = fromQuery(url) ?? fromSchemeHost(url);
  else link = fromQuery(url) ?? fromShortHost(url);
  if (!link) return null;

  const rawPassword =
    url.searchParams.get("senha") ??
    url.searchParams.get("password") ??
    url.searchParams.get("vpnPassword");
  const vpnPassword = rawPassword ? String(rawPassword).slice(0, 128) : "";
  return vpnPassword ? { ...link, vpnPassword } : link;
}

/** The first vertice:// argument is the link the OS launched us with. */
export function deepLinkFromArgv(argv) {
  for (const argument of Array.isArray(argv) ? argv : []) {
    const link = parseVerticeLink(argument);
    if (link) return link;
  }
  return null;
}
