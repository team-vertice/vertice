// Link preview: what is read from a page and, above all, what the server refuses to search. A
// server that searches for any URL in the chat becomes a bridge for the internal network
// (SSRF) — refusal tests are worth more than the others.
import { strict as assert } from "node:assert";
import http from "node:http";
import { after, describe, it } from "node:test";
import { createPreviewFetcher, isPublicAddress } from "./preview.js";

const servers = [];
function serve(routes) {
  return new Promise((resolve) => {
    const server = http.createServer((request, response) => {
      const route = routes[request.url];
      if (!route) return response.writeHead(404).end();
      route(response);
    });
    server.listen(0, "127.0.0.1", () => {
      servers.push(server);
      resolve(`http://127.0.0.1:${server.address().port}`);
    });
  });
}
after(() => servers.forEach((s) => (s.closeAllConnections(), s.close())));

const html = (body) => (response) => {
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  response.end(body);
};

// The tests serve in 127.0.0.1, which the protection refuses on purpose: here it is exchanged
// for one that releases only the test server.
const onlyTest = (address) => address === "127.0.0.1";

describe("what the server refuses to fetch", () => {
  for (const address of [
    "127.0.0.1", "10.0.0.5", "172.16.3.4", "192.168.31.2", "169.254.169.254",
    "100.64.0.1", "0.0.0.0", "::1", "fe80::1", "fd00::1", "::ffff:192.168.0.1",
  ])
    it(`${address} is internal`, () => assert.equal(isPublicAddress(address), false));

  for (const address of ["8.8.8.8", "104.16.0.1", "2606:4700::1111"])
    it(`${address} is public`, () => assert.equal(isPublicAddress(address), true));

  it("with the default protection, an internal address is not even fetched", async () => {
    const base = await serve({ "/": html("<title>secret</title>") });
    const search = createPreviewFetcher();
    assert.equal(await search(`${base}/`), null);
  });

  it("a redirect to an internal address is refused", async () => {
    // The first hop is "public" for the test; the destination is not.
    const internalServer = await serve({ "/": html("<title>internal panel</title>") });
    const base = await serve({
      "/go": (r) => r.writeHead(302, { Location: internalServer.replace("127.0.0.1", "localhost") + "/" }).end(),
    });
    const search = createPreviewFetcher({ allow: onlyTest });
    assert.equal(await search(`${base}/go`), null);
  });

  it("only http and https", async () => {
    const search = createPreviewFetcher({ allow: () => true });
    assert.equal(await search("file:///etc/passwd"), null);
    assert.equal(await search("ftp://exemplo.com/"), null);
  });
});

describe("what is read from the page", () => {
  it("title, description, image and site through Open Graph", async () => {
    const base = await serve({
      "/article": html(`<html><head>
        <meta property="og:title" content="Title &amp; more">
        <meta property="og:description" content="A description">
        <meta property="og:image" content="/cover.png">
        <meta property="og:site_name" content="Example">
        <title>other</title></head></html>`),
    });
    const search = createPreviewFetcher({ allow: onlyTest });
    assert.deepEqual(await search(`${base}/article`), {
      url: `${base}/article`,
      titulo: "Title & more",
      descricao: "A description",
      imagem: `${base}/cover.png`,
      site: "Example",
    });
  });

  it("without Open Graph, uses <title> and the meta description", async () => {
    const base = await serve({
      "/": html('<title> Simple page </title><meta name="description" content="about">'),
    });
    const preview = await createPreviewFetcher({ allow: onlyTest })(`${base}/`);
    assert.equal(preview.titulo, "Simple page");
    assert.equal(preview.descricao, "about");
    assert.equal(preview.site, "127.0.0.1");
  });

  it("follows an allowed redirect", async () => {
    const base = await serve({
      "/short": (r) => r.writeHead(301, { Location: "/long" }).end(),
      "/long": html("<title>destination</title>"),
    });
    assert.equal((await createPreviewFetcher({ allow: onlyTest })(`${base}/short`)).titulo, "destination");
  });

  it("a direct image link becomes an image preview", async () => {
    const base = await serve({
      "/photo.png": (r) => (r.writeHead(200, { "Content-Type": "image/png" }), r.end("png")),
    });
    const preview = await createPreviewFetcher({ allow: onlyTest })(`${base}/photo.png`);
    assert.equal(preview.imagem, `${base}/photo.png`);
  });

  it("a page with nothing useful gives no preview", async () => {
    const base = await serve({ "/": html("<p>text only</p>") });
    assert.equal(await createPreviewFetcher({ allow: onlyTest })(`${base}/`), null);
  });

  it("stops reading after the limit and gives up on slow responses", async () => {
    const base = await serve({
      // The title would only appear after 1 MB: beyond what is read.
      "/large": html("x".repeat(1024 * 1024) + "<title>too late</title>"),
      "/slow": () => {},
    });
    const search = createPreviewFetcher({ allow: onlyTest, timeoutMs: 300 });
    assert.equal(await search(`${base}/large`), null);
    const start = Date.now();
    assert.equal(await search(`${base}/slow`), null);
    assert.ok(Date.now() - start < 2000);
  });
});
