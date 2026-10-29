// Administrative panel: a separate port, only for the server owner. Show
// Event registration (live) and manages available installers.
// Protections: requires password; only serves local host (against DNS rebinding); actions
// that change something require a header that another page cannot send without
// preflight (against CSRF with the password already saved in the browser).
import { createHash, timingSafeEqual } from "node:crypto";
import http from "node:http";
import { criarRotasDeBots } from "./bots.js";
import { PAGINA } from "./page.js";
import { idiomaDaInstancia } from "../config/language.js";

const HOSTS_LOCAIS = new Set(["localhost", "127.0.0.1", "::1"]);
const resumo = (text) => createHash("sha256").update(String(text)).digest();
const igual = (a, b) => timingSafeEqual(resumo(a), resumo(b));

function nomeDoHost(cabecalho) {
  const host = String(cabecalho ?? "").toLowerCase();
  // [::1]:8081 → ::1 ; localhost:8081 → localhost
  return host.startsWith("[") ? host.slice(1, host.indexOf("]")) : host.replace(/:\d+$/, "");
}

const json = (resposta, status, body) => {
  resposta.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  resposta.end(JSON.stringify(body));
};

/**
 * @param {object} deps
 * @param {ReturnType<import("./log.js").criarRegistro>} deps.registro
 * @param {ReturnType<import("./installers.js").criarInstaladores>} deps.instaladores
 * @param {object|null} [deps.bots] bots module (without it, the tab warns that it is turned off)
 * @param {() => object[]} [deps.salas] server rooms, to choose bot channels
 * @param {string} deps.senha mandatory: without it the panel will not open
 * @param {string[]} [deps.hostsPermitidos] plus localhost; "*" accepts any host
 *   (open panel to the network: the password is the only barrier)
 */
export function criarAdmin({
  registro,
  instaladores,
  bots = null,
  salas = () => [],
  senha,
  usuario = "admin",
  hostsPermitidos = [],
}) {
  if (!senha) throw new Error("O painel administrativo precisa de uma senha (VERTICE_ADMIN_SENHA).");
  const hosts = new Set([...HOSTS_LOCAIS, ...hostsPermitidos.map((h) => h.toLowerCase())]);
  const conexoes = new Set();
  const atenderBots = criarRotasDeBots({ bots, salas });
  let server = null;

  const ipDe = (pedido) => pedido.socket.remoteAddress ?? "?";
  const autenticado = (pedido) => {
    const [tipo, valor] = String(pedido.headers.authorization ?? "").split(" ");
    if (tipo !== "Basic" || !valor) return false;
    const credencial = Buffer.from(valor, "base64").toString();
    const separador = credencial.indexOf(":");
    if (separador < 0) return false;
    // The two comparisons always run: time doesn't tell which one was wrong.
    const usuarioCerto = igual(credencial.slice(0, separador), usuario);
    const senhaCerta = igual(credencial.slice(separador + 1), senha);
    return usuarioCerto && senhaCerta;
  };

  function aoVivo(pedido, resposta) {
    resposta.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
    resposta.write("retry: 2000\n\n");
    const stop = registro.assinar((event) => resposta.write(`data: ${JSON.stringify(event)}\n\n`));
    // Proxies cut silent connection: a comment every 20 s keeps it open.
    const batida = setInterval(() => resposta.write(": batida\n\n"), 20_000);
    const fim = () => {
      clearInterval(batida);
      stop();
    };
    pedido.on("close", fim);
    resposta.on("close", fim);
  }

  async function enviar(pedido, resposta, url) {
    const data = {
      sistema: url.searchParams.get("sistema"),
      rotulo: url.searchParams.get("rotulo"),
      versao: url.searchParams.get("versao"),
      nome: url.searchParams.get("nome"),
      // With the size, MinIO receives the file in small chunks.
      tamanhoDeclarado: Number(pedido.headers["content-length"]) || undefined,
    };
    try {
      const input = await instaladores.salvar(pedido, data);
      registro.info("admin", `instalador enviado: ${input.rotulo} ${input.versao} (${input.nome})`, {
        id: input.id,
        tamanho: input.tamanho,
        sha256: input.sha256,
      });
      json(resposta, 201, { instalador: input });
    } catch (erro) {
      const large = erro.codigo === "grande-demais";
      registro.aviso("admin", `envio de instalador recusado: ${erro.message}`, { nome: data.nome, sistema: data.sistema });
      if (!large && erro.codigo !== "invalido") throw erro;
      resposta.setHeader("Connection", "close");
      json(resposta, large ? 413 : 400, { erro: erro.message, codigo: erro.codigo });
    }
  }

  async function atender(pedido, resposta) {
    if (!hosts.has("*") && !hosts.has(nomeDoHost(pedido.headers.host))) {
      registro.aviso("admin", "pedido recusado: Host não permitido", { host: pedido.headers.host, ip: ipDe(pedido) });
      return json(resposta, 403, { erro: "Host não permitido.", codigo: "host-nao-permitido" });
    }
    if (!autenticado(pedido)) {
      registro.aviso("admin", "falha de login no painel", { ip: ipDe(pedido) });
      resposta.writeHead(401, { "WWW-Authenticate": 'Basic realm="Vertice painel", charset="UTF-8"' });
      return resposta.end("Login necessário.");
    }
    const url = new URL(pedido.url, "http://painel");
    const { pathname } = url;
    const muda = pedido.method !== "GET" && pedido.method !== "HEAD";
    if (muda && pedido.headers["x-vertice-admin"] !== "1") return json(resposta, 403, { erro: "Pedido não autorizado.", codigo: "nao-autorizado" });

    if (pedido.method === "GET" && pathname === "/") {
      resposta.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      // The instance's default language appears on the page without build; the selector
      // stores the choice of the panel user in this browser.
      return resposta.end(
        PAGINA.replace('"__VERTICE_IDIOMA__"', JSON.stringify(idiomaDaInstancia())),
      );
    }
    if (pedido.method === "GET" && pathname === "/api/logs") {
      const p = url.searchParams;
      return json(resposta, 200, {
        eventos: registro.recentes({
          nivel: p.get("nivel") ?? undefined,
          busca: p.get("busca") ?? undefined,
          depoisDe: Number(p.get("depoisDe")) || 0,
          limite: Math.min(Number(p.get("limite")) || 500, 2000),
        }),
      });
    }
    if (pedido.method === "GET" && pathname === "/api/logs/ao-vivo") return aoVivo(pedido, resposta);
    if (await atenderBots(pedido, resposta, url)) return;
    if (pedido.method === "GET" && pathname === "/api/instaladores")
      return json(resposta, 200, { instaladores: await instaladores.listar() });
    if (pedido.method === "POST" && pathname === "/api/instaladores") return enviar(pedido, resposta, url);
    const deleteMessage = pedido.method === "DELETE" && /^\/api\/instaladores\/([\w-]+)$/.exec(pathname);
    if (deleteMessage) {
      const id = deleteMessage[1];
      const input = (await instaladores.listar()).find((i) => i.id === id);
      if (!(await instaladores.apagar(id))) return json(resposta, 404, { erro: "Instalador não encontrado.", codigo: "nao-encontrado" });
      registro.info("admin", `instalador apagado: ${input?.rotulo} ${input?.versao} (${input?.nome})`, { id });
      resposta.writeHead(204);
      return resposta.end();
    }
    return json(resposta, 404, { erro: "Não encontrado.", codigo: "nao-encontrado" });
  }

  return {
    /**
 * Open the door. Default: only the machine itself (host 127.0.0.1).
 */
    abrir({ porta, host = "127.0.0.1" }) {
      server = http.createServer((pedido, resposta) => {
        atender(pedido, resposta).catch((error) => {
          registro.erro("admin", `erro no painel: ${error.message}`);
          if (!resposta.headersSent) json(resposta, 500, { erro: "Erro interno.", codigo: "interno" });
          else resposta.end();
        });
      });
      server.on("connection", (c) => {
        conexoes.add(c);
        c.on("close", () => conexoes.delete(c));
      });
      return new Promise((resolver, rejeitar) => {
        server.once("error", rejeitar);
        server.listen(porta, host, () => {
          const address = server.address();
          registro.info("admin", `painel administrativo em http://${host}:${address.port}`);
          resolver({ porta: address.port });
        });
      });
    },
    fechar() {
      return new Promise((pronto) => {
        if (!server) return pronto();
        for (const c of conexoes) c.destroy();
        server.close(() => pronto());
      });
    },
  };
}
