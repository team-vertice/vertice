// Link preview: what is read from a page and, above all, what the server refuses to search. A
// server that searches for any URL in the chat becomes a bridge for the internal network
// (SSRF) — refusal tests are worth more than the others.
import { strict as assert } from "node:assert";
import http from "node:http";
import { after, describe, it } from "node:test";
import { criarBuscadorDePrevia, enderecoPublico } from "./preview.js";

const servidores = [];
function servir(rotas) {
  return new Promise((resolve) => {
    const server = http.createServer((pedido, resposta) => {
      const rota = rotas[pedido.url];
      if (!rota) return resposta.writeHead(404).end();
      rota(resposta);
    });
    server.listen(0, "127.0.0.1", () => {
      servidores.push(server);
      resolve(`http://127.0.0.1:${server.address().port}`);
    });
  });
}
after(() => servidores.forEach((s) => (s.closeAllConnections(), s.close())));

const html = (body) => (resposta) => {
  resposta.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  resposta.end(body);
};

// The tests serve in 127.0.0.1, which the protection refuses on purpose: here it is exchanged
// for one that releases only the test server.
const soOTeste = (address) => address === "127.0.0.1";

describe("o que o servidor se recusa a buscar", () => {
  for (const address of [
    "127.0.0.1", "10.0.0.5", "172.16.3.4", "192.168.31.2", "169.254.169.254",
    "100.64.0.1", "0.0.0.0", "::1", "fe80::1", "fd00::1", "::ffff:192.168.0.1",
  ])
    it(`${address} é interno`, () => assert.equal(enderecoPublico(address), false));

  for (const address of ["8.8.8.8", "104.16.0.1", "2606:4700::1111"])
    it(`${address} é público`, () => assert.equal(enderecoPublico(address), true));

  it("com a proteção padrão, endereço interno nem é buscado", async () => {
    const base = await servir({ "/": html("<title>segredo</title>") });
    const search = criarBuscadorDePrevia();
    assert.equal(await search(`${base}/`), null);
  });

  it("redirecionamento para endereço interno é recusado", async () => {
    // The first hop is "public" for the test; destiny does not.
    const interno = await servir({ "/": html("<title>painel interno</title>") });
    const base = await servir({
      "/vai": (r) => r.writeHead(302, { Location: interno.replace("127.0.0.1", "localhost") + "/" }).end(),
    });
    const search = criarBuscadorDePrevia({ permitir: soOTeste });
    assert.equal(await search(`${base}/vai`), null);
  });

  it("só http e https", async () => {
    const search = criarBuscadorDePrevia({ permitir: () => true });
    assert.equal(await search("file:///etc/passwd"), null);
    assert.equal(await search("ftp://exemplo.com/"), null);
  });
});

describe("o que se lê da página", () => {
  it("título, descrição, imagem e site pelo Open Graph", async () => {
    const base = await servir({
      "/artigo": html(`<html><head>
        <meta property="og:title" content="Título &amp; mais">
        <meta property="og:description" content="Uma descrição">
        <meta property="og:image" content="/capa.png">
        <meta property="og:site_name" content="Exemplo">
        <title>outro</title></head></html>`),
    });
    const search = criarBuscadorDePrevia({ permitir: soOTeste });
    assert.deepEqual(await search(`${base}/artigo`), {
      url: `${base}/artigo`,
      titulo: "Título & mais",
      descricao: "Uma descrição",
      imagem: `${base}/capa.png`,
      site: "Exemplo",
    });
  });

  it("sem Open Graph, usa <title> e a meta description", async () => {
    const base = await servir({
      "/": html('<title> Página simples </title><meta name="description" content="sobre">'),
    });
    const previa = await criarBuscadorDePrevia({ permitir: soOTeste })(`${base}/`);
    assert.equal(previa.titulo, "Página simples");
    assert.equal(previa.descricao, "sobre");
    assert.equal(previa.site, "127.0.0.1");
  });

  it("segue redirecionamento permitido", async () => {
    const base = await servir({
      "/curto": (r) => r.writeHead(301, { Location: "/longo" }).end(),
      "/longo": html("<title>destino</title>"),
    });
    assert.equal((await criarBuscadorDePrevia({ permitir: soOTeste })(`${base}/curto`)).titulo, "destino");
  });

  it("link direto para imagem vira prévia de imagem", async () => {
    const base = await servir({
      "/foto.png": (r) => (r.writeHead(200, { "Content-Type": "image/png" }), r.end("png")),
    });
    const previa = await criarBuscadorDePrevia({ permitir: soOTeste })(`${base}/foto.png`);
    assert.equal(previa.imagem, `${base}/foto.png`);
  });

  it("página sem nada aproveitável não dá prévia", async () => {
    const base = await servir({ "/": html("<p>só texto</p>") });
    assert.equal(await criarBuscadorDePrevia({ permitir: soOTeste })(`${base}/`), null);
  });

  it("para de ler depois do limite e desiste de quem demora", async () => {
    const base = await servir({
      // The title would only appear after 1 MB: beyond what is read.
      "/grande": html("x".repeat(1024 * 1024) + "<title>tarde demais</title>"),
      "/lento": () => {},
    });
    const search = criarBuscadorDePrevia({ permitir: soOTeste, prazoMs: 300 });
    assert.equal(await search(`${base}/grande`), null);
    const start = Date.now();
    assert.equal(await search(`${base}/lento`), null);
    assert.ok(Date.now() - start < 2000);
  });
});
