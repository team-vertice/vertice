// Official provider configuration shared by the central account flow and the
// official themes catalog.
//
// VERTICE_OFFICIAL_PROVIDER_URL is the single source of truth. The three
// advanced variables exist only for deployments where those services live on
// different origins.
export const DEFAULT_OFFICIAL_PROVIDER_URL = "https://vertice.devcesar.com";

function cleanUrl(value) {
  const raw = String(value ?? "").trim();
  return raw ? raw.replace(/\/+$/, "") : "";
}

function originOf(value) {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/** Base URL of the official provider (central account + themes catalog). */
export function officialProviderUrl(env = process.env) {
  return cleanUrl(env.VERTICE_OFFICIAL_PROVIDER_URL) ||
    DEFAULT_OFFICIAL_PROVIDER_URL;
}

/** Central account provider URL. Override: VERTICE_CENTRAL_URL. */
export function centralBaseUrl(env = process.env, fallback = null) {
  return cleanUrl(env.VERTICE_CENTRAL_URL) ||
    cleanUrl(env.VERTICE_OFFICIAL_PROVIDER_URL) ||
    cleanUrl(fallback) ||
    DEFAULT_OFFICIAL_PROVIDER_URL;
}

/** Official themes catalog URL. Override: VERTICE_OFFICIAL_THEMES_URL. */
export function officialThemesBaseUrl(env = process.env, fallback = null) {
  return cleanUrl(env.VERTICE_OFFICIAL_THEMES_URL) ||
    cleanUrl(env.VERTICE_OFFICIAL_PROVIDER_URL) ||
    cleanUrl(fallback) ||
    DEFAULT_OFFICIAL_PROVIDER_URL;
}

/** Official apps catalog URL. Override: VERTICE_OFFICIAL_APPS_URL. */
export function officialAppsBaseUrl(env = process.env, fallback = null) {
  return cleanUrl(env.VERTICE_OFFICIAL_APPS_URL) ||
    cleanUrl(env.VERTICE_OFFICIAL_PROVIDER_URL) ||
    cleanUrl(fallback) ||
    DEFAULT_OFFICIAL_PROVIDER_URL;
}

/**
 * Origins allowed to issue central link tokens. When
 * VERTICE_CENTRAL_ISSUERS is empty, only the central provider origin is
 * trusted. The variable is comma-separated and only replaces that default
 * when it contains at least one origin.
 */
export function centralIssuerAllowed(issuerUrl, env = process.env) {
  const issuerOrigin = originOf(issuerUrl);
  if (!issuerOrigin) return false;
  const configured = String(env.VERTICE_CENTRAL_ISSUERS ?? "")
    .split(",")
    .map((item) => cleanUrl(item))
    .filter(Boolean)
    .map((item) => originOf(item));
  if (configured.length)
    return configured.includes(issuerOrigin);
  return originOf(centralBaseUrl(env)) === issuerOrigin;
}

/**
 * Whether this server is the official server of the build.
 *
 * VERTICE_IS_OFFICIAL_SERVER=1/0 forces the role. When empty, the role is
 * derived from the request's public URL: the server is official when its
 * origin matches VERTICE_OFFICIAL_PROVIDER_URL (or the default provider).
 */
export function isOfficialServer(publicUrl, env = process.env) {
  const flag = String(env.VERTICE_IS_OFFICIAL_SERVER ?? "")
    .trim()
    .toLowerCase();
  if (flag === "1" || flag === "true") return true;
  if (flag === "0" || flag === "false") return false;
  const requestOrigin = originOf(publicUrl);
  if (!requestOrigin) return false;
  return requestOrigin === originOf(officialProviderUrl(env));
}
