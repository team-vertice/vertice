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

const INTERNOS = new BlockList();
for (const [rede, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4],
])
  INTERNOS.addSubnet(rede, bits, "ipv4");
for (const [rede, bits] of [["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]])
  INTERNOS.addSubnet(rede, bits, "ipv6");

/**
 * Is the address (already resolved) from the internet, and not from the internal network?
 */
export function enderecoPublico(address) {
  // IPv4 written as IPv6 (::ffff:192.168.0.1) counts as the IPv4 that it is.
  const mapeado = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  const ip = mapeado ?? address;
  const familia = isIP(ip);
  if (!familia) return false;
  return !INTERNOS.check(ip, familia === 4 ? "ipv4" : "ipv6");
}

const decodificar = (text) =>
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

function meta(html, ...nomes) {
  for (const name of nomes) {
    // property="og:x" content="…" or content="…" property="og:x", with single or double quotes.
    const before = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']*)["']`, "i");
    const after = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${name}["']`, "i");
    const achado = before.exec(html)?.[1] ?? after.exec(html)?.[1];
    if (achado) return decodificar(achado);
  }
  return null;
}

const corte = (text, size) => (text && text.length > size ? `${text.slice(0, size - 1)}…` : text);

function urlSegura(bruta, base) {
  try {
    const url = new URL(bruta, base);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * @param {object} [opcoes]
 * @param {(endereco: string) => boolean} [opcoes.permitir] which addresses
 *   solved can be searched; Default: only public ones. Tests change.
 * @param {number} [opcoes.prazoMs]  maximum time for each search
 * @param {number} [opcoes.maxBytes] maximum bytes read from the page
 */
export function criarBuscadorDePrevia({ permitir = enderecoPublico, prazoMs = 5000, maxBytes = 512 * 1024 } = {}) {
  // Resolves the name and only connects if ALL addresses are allowed: this way the address
  // given is exactly the one used in the connection.
  const lookup = (name, opcoes, pronto) =>
    resolverNome(name, { ...opcoes, all: true }, (error, enderecos) => {
      if (error) return pronto(error);
      if (!enderecos.length || !enderecos.every((e) => permitir(e.address)))
        return pronto(Object.assign(new Error("endereço interno recusado"), { code: "EINTERNO" }));
      if (opcoes.all) return pronto(null, enderecos);
      pronto(null, enderecos[0].address, enderecos[0].family);
    });

  function pedir(url, saltos, prazo) {
    return new Promise((resolve) => {
      const destination = new URL(url);
      // Literal IP also passes through the conference (lookup does not run for IPs).
      if (isIP(destination.hostname.replace(/^\[|\]$/g, "")) && !permitir(destination.hostname.replace(/^\[|\]$/g, "")))
        return resolve(null);
      const cliente = destination.protocol === "https:" ? https : http;
      const pedido = cliente.get(
        destination,
        {
          lookup,
          signal: prazo,
          headers: {
            "User-Agent": "VerticeBot/1.0 (prévia de link do chat)",
            Accept: "text/html,application/xhtml+xml,image/*;q=0.8",
          },
        },
        (resposta) => {
          const { statusCode = 0, headers } = resposta;
          if (statusCode >= 300 && statusCode < 400 && headers.location) {
            resposta.resume();
            const next = urlSegura(headers.location, destination);
            return resolve(saltos > 0 && next ? pedir(next, saltos - 1, prazo) : null);
          }
          const tipo = String(headers["content-type"] ?? "").toLowerCase();
          if (statusCode !== 200) return resposta.resume(), resolve(null);
          if (tipo.startsWith("image/")) {
            resposta.resume();
            return resolve({ url: destination.href, imagem: destination.href, tipo: "imagem" });
          }
          if (!tipo.includes("html")) return resposta.resume(), resolve(null);
          let lido = "";
          let bytes = 0;
          resposta.setEncoding("utf8");
          resposta.on("data", (pedaco) => {
            bytes += Buffer.byteLength(pedaco);
            lido += pedaco;
            // What matters is in the <head>; you've crossed the line, stop reading.
            if (bytes > maxBytes || /<\/head>/i.test(lido)) resposta.destroy();
          });
          const terminar = () => resolve({ url: destination.href, html: lido.slice(0, maxBytes), tipo: "pagina" });
          resposta.on("end", terminar);
          resposta.on("close", terminar);
        },
      );
      pedido.on("error", () => resolve(null));
    });
  }

  /**
   * The preview of the link, or null (internal link, down, with nothing useful…).
   */
  return async function buscar(address) {
    const url = urlSegura(address);
    if (!url) return null;
    const prazo = AbortSignal.timeout(prazoMs);
    let resultado;
    try {
      resultado = await pedir(url, 3, prazo);
    } catch {
      return null;
    }
    if (!resultado) return null;
    if (resultado.tipo === "imagem")
      return { url, titulo: null, descricao: null, imagem: resultado.imagem, site: new URL(url).hostname };
    const { html } = resultado;
    const title = meta(html, "og:title", "twitter:title") ?? decodificar(/<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? "");
    const description = meta(html, "og:description", "twitter:description", "description");
    const imagemBruta = meta(html, "og:image", "og:image:url", "twitter:image");
    const imagem = imagemBruta ? urlSegura(imagemBruta, resultado.url) : null;
    if (!title && !description && !imagem) return null;
    return {
      url,
      titulo: corte(title || null, 200),
      descricao: corte(description, 300),
      imagem,
      site: corte(meta(html, "og:site_name") ?? new URL(resultado.url).hostname, 80),
    };
  };
}
