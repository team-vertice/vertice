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

const event = (id, extra = {}) => ({ id, quando: 1000 + id, nivel: "info", origem: "sala", mensagem: `m${id}`, dados: { n: id }, ...extra });
const entry = (id, extra = {}) => ({ id, sistema: "linux", rotulo: "Linux (.deb)", versao: "1.4.3", nome: "v.deb", tamanho: 10, sha256: "a".repeat(64), enviadoEm: 5, ...extra });

function contract(name, url) {
  describe(name, () => {
    it("logs: writes in batches and loads the newest first, in order, with data", async () => {
      const { logs } = await setup(url);
      await logs.write([event(1), event(2), event(3, { dados: null })]);
      assert.deepEqual((await logs.load(2)).map((e) => e.id), [2, 3]);
      const all = await logs.load(10);
      assert.deepEqual(all[0], event(1));
      assert.equal(all[2].dados, null);
    });

    it("logs: prune deletes what is older than the limit", async () => {
      const { logs } = await setup(url);
      await logs.write([event(1, { quando: 100 }), event(2, { quando: 900 })]);
      await logs.prune(500);
      assert.deepEqual((await logs.load(10)).map((e) => e.id), [2]);
    });

    it("catalog: inserts, lists and removes", async () => {
      const { catalog } = await setup(url);
      await catalog.insert(entry("a"));
      await catalog.insert(entry("b", { rotulo: "Windows", sistema: "windows" }));
      assert.deepEqual((await catalog.list()).map((e) => e.id).sort(), ["a", "b"]);
      assert.deepEqual((await catalog.list()).find((e) => e.id === "a"), entry("a"));
      await catalog.remove(["a"]);
      assert.deepEqual((await catalog.list()).map((e) => e.id), ["b"]);
    });
  });
}

describe("SQLite in a folder that does not exist yet", () => {
  it("creates the file's folder (chat only creates it later)", async () => {
    const folder = mkdtempSync(join(tmpdir(), "persistencia-"));
    try {
      const p = await openPersistence({ file: join(folder, "dados", "novo", "admin.sqlite") });
      await p.logs.write([event(1)]);
      assert.equal((await p.logs.load(5)).length, 1);
      await p.close();
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

contract("SQLite persistence", null);
if (POSTGRES) contract("Postgres persistence", POSTGRES);
