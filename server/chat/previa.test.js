// Prévia de links: o que se lê de uma página e, sobretudo, o que o servidor
// se recusa a buscar. Um servidor que busca qualquer URL do chat vira ponte
// para a rede interna (SSRF) — os testes de recusa valem mais que os outros.
import { strict as assert } from "node:assert";
import http from "node:http";
import { after, describe, it } from "node:test";
import { criarBuscadorDePrevia, enderecoPublico } from "./previa.js";

const servidores = [];
function servir(rotas) {
  return new Promise((resolve) => {
    const servidor = http.createServer((pedido, resposta) => {
      const rota = rotas[pedido.url];
      if (!rota) return resposta.writeHead(404).end();
      rota(resposta);
    });
    servidor.listen(0, "127.0.0.1", () => {
      servidores.push(servidor);
      resolve(`http://127.0.0.1:${servidor.address().port}`);
    });
  });
}
after(() => servidores.forEach((s) => (s.closeAllConnections(), s.close())));

const html = (corpo) => (resposta) => {
  resposta.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  resposta.end(corpo);
};

// Os testes servem em 127.0.0.1, que a proteção recusa de propósito: aqui ela
// é trocada por uma que libera só o servidor do teste.
const soOTeste = (endereco) => endereco === "127.0.0.1";

describe("o que o servidor se recusa a buscar", () => {
  for (const endereco of [
    "127.0.0.1", "10.0.0.5", "172.16.3.4", "192.168.31.2", "169.254.169.254",
    "100.64.0.1", "0.0.0.0", "::1", "fe80::1", "fd00::1", "::ffff:192.168.0.1",
  ])
    it(`${endereco} é interno`, () => assert.equal(enderecoPublico(endereco), false));

  for (const endereco of ["8.8.8.8", "104.16.0.1", "2606:4700::1111"])
    it(`${endereco} é público`, () => assert.equal(enderecoPublico(endereco), true));

  it("com a proteção padrão, endereço interno nem é buscado", async () => {
    const base = await servir({ "/": html("<title>segredo</title>") });
    const buscar = criarBuscadorDePrevia();
    assert.equal(await buscar(`${base}/`), null);
  });

  it("redirecionamento para endereço interno é recusado", async () => {
    // O primeiro salto é "público" para o teste; o destino não.
    const interno = await servir({ "/": html("<title>painel interno</title>") });
    const base = await servir({
      "/vai": (r) => r.writeHead(302, { Location: interno.replace("127.0.0.1", "localhost") + "/" }).end(),
    });
    const buscar = criarBuscadorDePrevia({ permitir: soOTeste });
    assert.equal(await buscar(`${base}/vai`), null);
  });

  it("só http e https", async () => {
    const buscar = criarBuscadorDePrevia({ permitir: () => true });
    assert.equal(await buscar("file:///etc/passwd"), null);
    assert.equal(await buscar("ftp://exemplo.com/"), null);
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
    const buscar = criarBuscadorDePrevia({ permitir: soOTeste });
    assert.deepEqual(await buscar(`${base}/artigo`), {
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
      // O título só viria depois de 1 MB: além do que se lê.
      "/grande": html("x".repeat(1024 * 1024) + "<title>tarde demais</title>"),
      "/lento": () => {},
    });
    const buscar = criarBuscadorDePrevia({ permitir: soOTeste, prazoMs: 300 });
    assert.equal(await buscar(`${base}/grande`), null);
    const inicio = Date.now();
    assert.equal(await buscar(`${base}/lento`), null);
    assert.ok(Date.now() - inicio < 2000);
  });
});
