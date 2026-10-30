// Panel persistence contract: the same set applies to SQLite and
// Postgres (this only runs with VERTICE_TESTE_DATABASE_URL, in a "..._test" database:
// the tests drop the panel tables).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { openPersistence } from "./persistence.js";

const POSTGRES = process.env.VERTICE_TESTE_DATABASE_URL;
if (POSTGRES && !/_teste$/.test(new URL(POSTGRES).pathname.slice(1)))
  throw new Error('VERTICE_TESTE_DATABASE_URL precisa apontar para um banco terminado em "_teste".');

const openConnections = [];
after(() => Promise.all(openConnections.map((p) => p.close())));

async function setup(url) {
  const p = await openPersistence(url ? { url } : { file: ":memory:" });
  openConnections.push(p);
  await p.db.deleteFrom("admin_events").execute();
  await p.db.deleteFrom("admin_installers").execute();
  return p;
}

const evento = (id, extra = {}) => ({ id, quando: 1000 + id, nivel: "info", origem: "sala", mensagem: `m${id}`, dados: { n: id }, ...extra });
const entrada = (id, extra = {}) => ({ id, sistema: "linux", rotulo: "Linux (.deb)", versao: "1.4.3", nome: "v.deb", tamanho: 10, sha256: "a".repeat(64), enviadoEm: 5, ...extra });

function contrato(name, url) {
  describe(name, () => {
    it("logs: grava em lote e carrega os mais recentes, em ordem, com dados", async () => {
      const { logs } = await setup(url);
      await logs.write([evento(1), evento(2), evento(3, { dados: null })]);
      assert.deepEqual((await logs.load(2)).map((e) => e.id), [2, 3]);
      const all = await logs.load(10);
      assert.deepEqual(all[0], evento(1));
      assert.equal(all[2].dados, null);
    });

    it("logs: podar apaga o que é mais velho que o limite", async () => {
      const { logs } = await setup(url);
      await logs.write([evento(1, { quando: 100 }), evento(2, { quando: 900 })]);
      await logs.prune(500);
      assert.deepEqual((await logs.load(10)).map((e) => e.id), [2]);
    });

    it("catálogo: insere, lista e remove", async () => {
      const { catalog } = await setup(url);
      await catalog.insert(entrada("a"));
      await catalog.insert(entrada("b", { rotulo: "Windows", sistema: "windows" }));
      assert.deepEqual((await catalog.list()).map((e) => e.id).sort(), ["a", "b"]);
      assert.deepEqual((await catalog.list()).find((e) => e.id === "a"), entrada("a"));
      await catalog.remove(["a"]);
      assert.deepEqual((await catalog.list()).map((e) => e.id), ["b"]);
    });
  });
}

describe("SQLite em folder que ainda não existe", () => {
  it("cria a folder do arquivo (o chat só a cria depois)", async () => {
    const folder = mkdtempSync(join(tmpdir(), "persistencia-"));
    try {
      const p = await openPersistence({ file: join(folder, "dados", "novo", "admin.sqlite") });
      await p.logs.write([evento(1)]);
      assert.equal((await p.logs.load(5)).length, 1);
      await p.close();
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

contrato("persistência no SQLite", null);
if (POSTGRES) contrato("persistência no Postgres", POSTGRES);
