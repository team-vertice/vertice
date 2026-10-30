// Preview of links (title, description, image), like on Discord. Whoever seeks is the server —
// the browser cannot, for CORS —, and a server that searches any URL in the chat is a bridge
// to the internal network (SSRF): someone sends http://192.168.31.2:9021 and the server goes
// there. That's why:
//
// - only http and https;
// - the address is checked ON CONNECTION (by `lookup`), not before: checking the
//   name and then connecting would let DNS swap the answer in between;
// - internal addresses are refused — localnet, localhost, link-local
//   (including 169.254.169.254, cloud metadata), CGNAT, local IPv6;
// - a maximum of 3 redirects, each one checked again;
// - short term and limited reading.
import { lookup as resolverNome } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP } from "node:net";

const INTERNAL = new BlockList();
for (const [network, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4],
])
  INTERNAL.addSubnet(network, bits, "ipv4");
for (const [network, bits] of [["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]])
  INTERNAL.addSubnet(network, bits, "ipv6");

/**
 * Is the address (already resolved) from the internet, and not from the internal network?
 */
export function isPublicAddress(address) {
  // IPv4 written as IPv6 (::ffff:192.168.0.1) counts as the IPv4 that it is.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  const ip = mapped ?? address;
  const family = isIP(ip);
  if (!family) return false;
  return !INTERNAL.check(ip, family === 4 ? "ipv4" : "ipv6");
}

const decode = (text) =>
  text
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

function meta(html, ...names) {
  for (const name of names) {
    // property="og:x" content="…" or content="…" property="og:x", with single or double quotes.
    const before = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']*)["']`, "i");
    const after = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${name}["']`, "i");
    const found = before.exec(html)?.[1] ?? after.exec(html)?.[1];
    if (found) return decode(found);
  }
  return null;
}

const truncate = (text, size) => (text && text.length > size ? `${text.slice(0, size - 1)}…` : text);

function safeUrl(raw, base) {
  try {
    const url = new URL(raw, base);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * @param {object} [options]
 * @param {(address: string) => boolean} [options.allow] which resolved addresses
 *   can be fetched. Default: only public ones. Tests override it.
 * @param {number} [options.timeoutMs]  maximum time for each fetch
 * @param {number} [options.maxBytes] maximum bytes read from the page
 */
export function createPreviewFetcher({ allow = isPublicAddress, timeoutMs = 5000, maxBytes = 512 * 1024 } = {}) {
  // Resolves the name and only connects if ALL addresses are allowed: this way the address
  // given is exactly the one used in the connection.
  const lookup = (name, options, done) =>
    resolverNome(name, { ...options, all: true }, (error, addresses) => {
      if (error) return done(error);
      if (!addresses.length || !addresses.every((e) => allow(e.address)))
        return done(Object.assign(new Error("endereço interno recusado"), { code: "EINTERNO" }));
      if (options.all) return done(null, addresses);
      done(null, addresses[0].address, addresses[0].family);
    });

  function requestUrl(url, redirects, deadline) {
    return new Promise((resolve) => {
      const destination = new URL(url);
      // Literal IP also passes through the conference (lookup does not run for IPs).
      if (isIP(destination.hostname.replace(/^\[|\]$/g, "")) && !allow(destination.hostname.replace(/^\[|\]$/g, "")))
        return resolve(null);
      const client = destination.protocol === "https:" ? https : http;
      const request = client.get(
        destination,
        {
          lookup,
          signal: deadline,
          headers: {
            "User-Agent": "VerticeBot/1.0 (prévia de link do chat)",
            Accept: "text/html,application/xhtml+xml,image/*;q=0.8",
          },
        },
        (response) => {
          const { statusCode = 0, headers } = response;
          if (statusCode >= 300 && statusCode < 400 && headers.location) {
            response.resume();
            const next = safeUrl(headers.location, destination);
            return resolve(redirects > 0 && next ? requestUrl(next, redirects - 1, deadline) : null);
          }
          const kind = String(headers["content-type"] ?? "").toLowerCase();
          if (statusCode !== 200) return response.resume(), resolve(null);
          if (kind.startsWith("image/")) {
            response.resume();
            return resolve({ url: destination.href, imagem: destination.href, tipo: "imagem" });
          }
          if (!kind.includes("html")) return response.resume(), resolve(null);
          let read = "";
          let bytes = 0;
          response.setEncoding("utf8");
          response.on("data", (chunk) => {
            bytes += Buffer.byteLength(chunk);
            read += chunk;
            // What matters is in the <head>; you've crossed the line, stop reading.
            if (bytes > maxBytes || /<\/head>/i.test(read)) response.destroy();
          });
          const finish = () => resolve({ url: destination.href, html: read.slice(0, maxBytes), tipo: "pagina" });
          response.on("end", finish);
          response.on("close", finish);
        },
      );
      request.on("error", () => resolve(null));
    });
  }

  /**
   * The preview of the link, or null (internal link, down, with nothing useful…).
   */
  return async function fetch(address) {
    const url = safeUrl(address);
    if (!url) return null;
    const deadline = AbortSignal.timeout(timeoutMs);
    let result;
    try {
      result = await requestUrl(url, 3, deadline);
    } catch {
      return null;
    }
    if (!result) return null;
    if (result.tipo === "imagem")
      return { url, titulo: null, descricao: null, imagem: result.imagem, site: new URL(url).hostname };
    const { html } = result;
    const title = meta(html, "og:title", "twitter:title") ?? decode(/<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? "");
    const description = meta(html, "og:description", "twitter:description", "description");
    const rawImage = meta(html, "og:image", "og:image:url", "twitter:image");
    const imagem = rawImage ? safeUrl(rawImage, result.url) : null;
    if (!title && !description && !imagem) return null;
    return {
      url,
      titulo: truncate(title || null, 200),
      descricao: truncate(description, 300),
      imagem,
      site: truncate(meta(html, "og:site_name") ?? new URL(result.url).hostname, 80),
    };
  };
}
