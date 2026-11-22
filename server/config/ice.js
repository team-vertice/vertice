// ICE configuration used by the modular server.
//
import { setDefaultResultOrder } from "node:dns";
import { optimizeIceServers } from "./ice-selection.js";

// Same reason as the main server: prefer IPv4 when the host publishes AAAA
// records but has no IPv6 route.
setDefaultResultOrder("ipv4first");

// A TURN URL without `username`/`credential` makes the browser reject the whole
// list (`TURN server requires a credential`) and the peer connection never
// starts. Cloudflare also wraps the list in `{ iceServers: [...] }`; both are
// normalized here, before the list reaches the client.
const fallbackIceServers = [
  {
    urls: ["stun:stun.l.google.com:19302"],
  },
  { urls: ["stun:stun.cloudflare.com:3478"] },
];

const TURN_URL = /^turns?:/i;

export function cleanIceServers(servers) {
  const valid = [];
  const seen = new Set();

  for (const server of servers ?? []) {
    const urls = []
      .concat(server?.urls ?? [])
      .map((url) => String(url).trim())
      .filter((url) => url && !/:53(\?|$)/.test(url));
    if (!urls.length) continue;

    const hasTurn = urls.some((url) => TURN_URL.test(url));
    if (hasTurn && (!server.username || !server.credential)) {
      console.warn(
        "ICE: dropping TURN without username/credential:",
        urls.join(", "),
      );
      continue;
    }

    const unique = urls.filter((url) => {
      if (seen.has(url)) return false;
      seen.add(url);
      return true;
    });
    if (!unique.length) continue;
    valid.push({ ...server, urls: unique });
  }

  return valid.length
    ? optimizeIceServers(valid)
    : optimizeIceServers(fallbackIceServers);
}

function listOf(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.iceServers)) return value.iceServers;
  if (value?.iceServers) return [value.iceServers];
  return [];
}

const CLOUDFLARE_TIMEOUT_MS = 5_000;
const CLOUDFLARE_CACHE_TTL_MS = 55 * 60 * 1000;
const CLOUDFLARE_RETRY_MS = 60_000;
let cloudflareCredencial = null;
let cloudflareFalhaAte = 0;
let cloudflareAvisado = false;

/** Turns the generic "fetch failed" into the real network cause. */
function descreverFalhaDeRede(cause) {
  const detalhe = cause?.cause;
  const primeiro = detalhe?.errors?.[0];
  const codigo =
    detalhe?.code ?? detalhe?.errno ?? primeiro?.code ?? primeiro?.errno;
  const mensagem = detalhe?.message ?? primeiro?.message ?? cause?.message;
  return [codigo, mensagem].filter(Boolean).join(": ") || "erro desconhecido";
}

function temTurn(servers) {
  return servers.some((server) =>
    [].concat(server.urls ?? []).some((url) => TURN_URL.test(String(url))),
  );
}

export async function generateCloudflareTurnCredentials() {
  const CLOUDFLARE_TURN_KEY_ID = process.env.CLOUDFLARE_TURN_KEY_ID;
  const CLOUDFLARE_TURN_API_TOKEN = process.env.CLOUDFLARE_TURN_API_TOKEN;

  if (!CLOUDFLARE_TURN_API_TOKEN || !CLOUDFLARE_TURN_KEY_ID) {
    return null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    CLOUDFLARE_TIMEOUT_MS,
  );
  let response;
  try {
    response = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${CLOUDFLARE_TURN_KEY_ID}/credentials/generate-ice-servers`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${CLOUDFLARE_TURN_API_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ttl: 3600,
        }),
        signal: controller.signal,
      },
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw new Error(`Failed to generate TURN credentials: ${response.status}`);
  }

  return response.json();
}

export async function getIceServers() {
  if (cloudflareCredencial && Date.now() < cloudflareCredencial.vence)
    return cloudflareCredencial.servidores;

  if (Date.now() >= cloudflareFalhaAte) {
    try {
      const cloudflare = await generateCloudflareTurnCredentials();
      const cloudflareList = cleanIceServers(listOf(cloudflare));
      // `cleanIceServers` always returns something; only use Cloudflare when it
      // actually configured TURN.
      if (temTurn(cloudflareList)) {
        cloudflareCredencial = {
          servidores: cloudflareList,
          vence: Date.now() + CLOUDFLARE_CACHE_TTL_MS,
        };
        if (cloudflareAvisado) {
          cloudflareAvisado = false;
          console.info("Cloudflare TURN available again.");
        }
        return cloudflareList;
      }
    } catch (error) {
      // Remember the failure for a minute: retrying on every connection only
      // floods the log.
      cloudflareFalhaAte = Date.now() + CLOUDFLARE_RETRY_MS;
      if (!cloudflareAvisado) {
        cloudflareAvisado = true;
        console.warn(
          `Cloudflare TURN unavailable (${descreverFalhaDeRede(error)}). Using fallback ICE; retrying in ${CLOUDFLARE_RETRY_MS / 1000}s.`,
        );
      }
    }
  }

  if (process.env.ICE_SERVERS_JSON) {
    try {
      const parsed = JSON.parse(process.env.ICE_SERVERS_JSON);
      const clean = cleanIceServers(listOf(parsed));
      if (clean.length) return clean;
    } catch {
      console.warn(
        "Invalid ICE_SERVERS_JSON; using automatic ICE configuration.",
      );
    }
  }

  const turnUrls = String(process.env.TURN_URL || "")
    .split(",")
    .map((url) => url.trim())
    .filter(Boolean);
  const turnUser = String(process.env.TURN_USER || "").trim();
  const turnPassword = String(process.env.TURN_PASSWORD || "");

  if (turnUrls.length && turnUser && turnPassword)
    return cleanIceServers([
      ...fallbackIceServers,
      { urls: turnUrls, username: turnUser, credential: turnPassword },
    ]);

  if (turnUrls.length || turnUser || turnPassword) {
    console.warn(
      "Incomplete TURN configuration; set TURN_URL, TURN_USER and TURN_PASSWORD together.",
    );
  }

  return fallbackIceServers;
}
