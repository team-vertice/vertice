import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { criarAdmin } from "./admin.js";
import { criarInstaladores } from "./installers.js";
import { criarRegistro } from "./log.js";

const pastas = [];
const abertos = [];
after(async () => {
  for (const a of abertos) await a.fechar();
  pastas.forEach((p) => rmSync(p, { recursive: true, force: true }));
});

async function subir(opcoes = {}) {
  const pasta = mkdtempSync(join(tmpdir(), "admin-"));
  pastas.push(pasta);
  const registro = criarRegistro();
  const instaladores = criarInstaladores({ pasta });
  const admin = criarAdmin({ registro, instaladores, senha: "segredo", ...opcoes });
  const { porta } = await admin.abrir({ porta: 0, host: "127.0.0.1" });
  abertos.push(admin);
  const base = `http://127.0.0.1:${porta}`;
  const basic = "Basic " + Buffer.from("admin:segredo").toString("base64");
  const pedir = (caminho, init = {}) =>
    fetch(base + caminho, { ...init, headers: { authorization: basic, ...init.headers } });
  return { admin, registro, instaladores, base, pedir, basic };
}
const marca = { "x-vertice-admin": "1" };

describe("admin panel", () => {
  it("without a configured password, it does not even open", () => {
    assert.throws(() => criarAdmin({ registro: criarRegistro(), instaladores: {}, senha: "" }), /senha/i);
  });

  it("requires the password: without it, 401 asking for login; wrong too; the right one enters", async () => {
    const { base, pedir } = await subir();
    const without = await fetch(base + "/");
    assert.equal(without.status, 401);
    assert.match(without.headers.get("www-authenticate"), /Basic/);
    const errada = await fetch(base + "/", { headers: { authorization: "Basic " + Buffer.from("admin:outra").toString("base64") } });
    assert.equal(errada.status, 401);
    const certa = await pedir("/");
    assert.equal(certa.status, 200);
    assert.match(await certa.text(), /<title[^>]*>.*Vértice/);
  });

  it("rejects an outside Host (DNS rebinding) even with the right password", async () => {
    const { base, basic } = await subir();
    const { porta } = { porta: new URL(base).port };
    const status = await new Promise((resolver, rejeitar) => {
      const pedido = http.request({ host: "127.0.0.1", port: porta, path: "/", headers: { authorization: basic, host: "atacante.exemplo" } }, (r) => {
        r.resume();
        resolver(r.statusCode);
      });
      pedido.on("error", rejeitar);
      pedido.end();
    });
    assert.equal(status, 403);
  });

  it("with hostsPermitidos '*', serves any Host — the password still applies", async () => {
    const { base, basic } = await subir({ hostsPermitidos: ["*"] });
    const port = new URL(base).port;
    const pedir = (headers) =>
      new Promise((resolver, rejeitar) => {
        const p = http.request({ host: "127.0.0.1", port: port, path: "/", headers }, (r) => {
          r.resume();
          resolver(r.statusCode);
        });
        p.on("error", rejeitar);
        p.end();
      });
    assert.equal(await pedir({ authorization: basic, host: "192.168.31.2:8081" }), 200);
    assert.equal(await pedir({ host: "192.168.31.2:8081" }), 401);
  });

  it("a login failure becomes an event in the log — and the password never", async () => {
    const { base, registro } = await subir();
    await fetch(base + "/", { headers: { authorization: "Basic " + Buffer.from("admin:tentativa-errada").toString("base64") } });
    const events = registro.recentes({ busca: "admin" });
    assert.ok(events.some((e) => e.nivel === "aviso" && /login/i.test(e.mensagem)));
    assert.equal(JSON.stringify(registro.recentes()).includes("tentativa-errada"), false);
  });

  it("logs: list with filters", async () => {
    const { pedir, registro } = await subir();
    registro.info("sala", "ana entrou");
    registro.erro("sala", "bia caiu");
    const all = await (await pedir("/api/logs")).json();
    assert.ok(all.eventos.some((e) => e.mensagem === "bia caiu"));
    const so = await (await pedir("/api/logs?nivel=erro&busca=bia")).json();
    assert.deepEqual(so.eventos.map((e) => e.mensagem), ["bia caiu"]);
  });

  it("live logs (SSE): the new event arrives", async () => {
    const { pedir, registro } = await subir();
    const resposta = await pedir("/api/logs/ao-vivo");
    assert.match(resposta.headers.get("content-type"), /text\/event-stream/);
    const leitor = resposta.body.getReader();
    registro.info("sala", "evento ao vivo");
    let text = "";
    const decoder = new TextDecoder();
    for (let i = 0; i < 20 && !text.includes("evento ao vivo"); i++) {
      const { value, done } = await leitor.read();
      if (done) break;
      text += decoder.decode(value);
    }
    await leitor.cancel();
    assert.match(text, /evento ao vivo/);
  });

  it("installers: upload, list and delete — and each action becomes an event", async () => {
    const { pedir, registro } = await subir();
    const enviado = await pedir(
      `/api/instaladores?sistema=linux&rotulo=${encodeURIComponent("Linux (.deb)")}&versao=1.4.3&nome=vertice.deb`,
      { method: "POST", headers: marca, body: "conteudo do deb" },
    );
    assert.equal(enviado.status, 201);
    const { instalador } = await enviado.json();
    assert.equal(instalador.tamanho, 15);
    const list = await (await pedir("/api/instaladores")).json();
    assert.deepEqual(list.instaladores.map((i) => i.id), [instalador.id]);
    const apagado = await pedir(`/api/instaladores/${instalador.id}`, { method: "DELETE", headers: marca });
    assert.equal(apagado.status, 204);
    assert.deepEqual((await (await pedir("/api/instaladores")).json()).instaladores, []);
    const messages = registro.recentes({ busca: "installer" }).map((e) => e.mensagem);
    assert.ok(messages.some((m) => /uploaded/.test(m)) && messages.some((m) => /deleted/.test(m)));
  });

  it("actions that change something require their own header (blocks requests from another page)", async () => {
    const { pedir, instaladores } = await subir();
    const without = await pedir("/api/instaladores?sistema=linux&rotulo=x&versao=1.0.0&nome=a.deb", { method: "POST", body: "x" });
    assert.equal(without.status, 403);
    assert.deepEqual(await instaladores.listar(), []);
  });

  it("invalid data returns 400 with the reason", async () => {
    const { pedir } = await subir();
    const r = await pedir("/api/instaladores?sistema=amiga&rotulo=x&versao=1.0.0&nome=a.deb", { method: "POST", headers: marca, body: "x" });
    assert.equal(r.status, 400);
    assert.match((await r.json()).erro, /sistema/i);
  });

  it("route that does not exist: 404", async () => {
    const { pedir } = await subir();
    assert.equal((await pedir("/nao-existe")).status, 404);
  });
});

describe("bots contract on the admin port", () => {
  it("serves the reference and both contracts, with the panel password", async () => {
    const { pedir } = await subir();

    const docs = await pedir("/api/bots/docs");
    assert.equal(docs.status, 200);
    assert.match(docs.headers.get("content-type"), /text\/html/);
    const html = await docs.text();
    assert.match(html, /bots contract/);
    // Self-sufficient: no scripting or outside styling (neither does the panel).
    assert.equal(/https?:\/\/[^"']+\.(js|css)/.test(html), false);

    const openapi = await pedir("/api/bots/openapi.json");
    assert.equal(openapi.status, 200);
    const spec = await openapi.json();
    assert.equal(spec.openapi, "3.1.0");
    assert.equal(spec.info.version, "2026-10");
    assert.ok(spec.paths["/api/bots/channels/{code}/messages"]);
    // The documentation is not the bot's API route: it does not appear in the contract.
    assert.equal(spec.paths["/api/bots/docs"], undefined);

    const asyncapi = await pedir("/api/bots/asyncapi.json");
    assert.equal(asyncapi.status, 200);
    assert.ok((await asyncapi.json()).components.messages.messageCreated);
  });

  it("without the panel password, no contract", async () => {
    const { base } = await subir();
    for (const caminho of ["/api/bots/docs", "/api/bots/openapi.json", "/api/bots/asyncapi.json"]) {
      const resposta = await fetch(base + caminho);
      assert.equal(resposta.status, 401, caminho);
    }
  });
});
