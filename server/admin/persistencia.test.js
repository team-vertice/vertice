// Contrato da persistência do painel: o mesmo conjunto vale para SQLite e
// Postgres (este só roda com VERTICE_TESTE_DATABASE_URL, num banco "..._teste":
// os testes apagam as tabelas do painel).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { abrirPersistencia } from "./persistencia.js";

const POSTGRES = process.env.VERTICE_TESTE_DATABASE_URL;
if (POSTGRES && !/_teste$/.test(new URL(POSTGRES).pathname.slice(1)))
  throw new Error('VERTICE_TESTE_DATABASE_URL precisa apontar para um banco terminado em "_teste".');

const abertas = [];
after(() => Promise.all(abertas.map((p) => p.encerrar())));

async function montar(url) {
  const p = await abrirPersistencia(url ? { url } : { arquivo: ":memory:" });
  abertas.push(p);
  await p.db.deleteFrom("admin_eventos").execute();
  await p.db.deleteFrom("admin_instaladores").execute();
  return p;
}

const evento = (id, extra = {}) => ({ id, quando: 1000 + id, nivel: "info", origem: "sala", mensagem: `m${id}`, dados: { n: id }, ...extra });
const entrada = (id, extra = {}) => ({ id, sistema: "linux", rotulo: "Linux (.deb)", versao: "1.4.3", nome: "v.deb", tamanho: 10, sha256: "a".repeat(64), enviadoEm: 5, ...extra });

function contrato(nome, url) {
  describe(nome, () => {
    it("logs: grava em lote e carrega os mais recentes, em ordem, com dados", async () => {
      const { logs } = await montar(url);
      await logs.gravar([evento(1), evento(2), evento(3, { dados: null })]);
      assert.deepEqual((await logs.carregar(2)).map((e) => e.id), [2, 3]);
      const todos = await logs.carregar(10);
      assert.deepEqual(todos[0], evento(1));
      assert.equal(todos[2].dados, null);
    });

    it("logs: podar apaga o que é mais velho que o limite", async () => {
      const { logs } = await montar(url);
      await logs.gravar([evento(1, { quando: 100 }), evento(2, { quando: 900 })]);
      await logs.podar(500);
      assert.deepEqual((await logs.carregar(10)).map((e) => e.id), [2]);
    });

    it("catálogo: insere, lista e remove", async () => {
      const { catalogo } = await montar(url);
      await catalogo.inserir(entrada("a"));
      await catalogo.inserir(entrada("b", { rotulo: "Windows", sistema: "windows" }));
      assert.deepEqual((await catalogo.listar()).map((e) => e.id).sort(), ["a", "b"]);
      assert.deepEqual((await catalogo.listar()).find((e) => e.id === "a"), entrada("a"));
      await catalogo.remover(["a"]);
      assert.deepEqual((await catalogo.listar()).map((e) => e.id), ["b"]);
    });
  });
}

describe("SQLite em pasta que ainda não existe", () => {
  it("cria a pasta do arquivo (o chat só a cria depois)", async () => {
    const pasta = mkdtempSync(join(tmpdir(), "persistencia-"));
    try {
      const p = await abrirPersistencia({ arquivo: join(pasta, "dados", "novo", "admin.sqlite") });
      await p.logs.gravar([evento(1)]);
      assert.equal((await p.logs.carregar(5)).length, 1);
      await p.encerrar();
    } finally {
      rmSync(pasta, { recursive: true, force: true });
    }
  });
});

contrato("persistência no SQLite", null);
if (POSTGRES) contrato("persistência no Postgres", POSTGRES);
