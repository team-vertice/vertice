import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createLog } from "./log.js";

describe("event log", () => {
  it("stores level, source, message and data, with an increasing number", () => {
    const registro = createLog({ now: () => 1000 });
    const a = registro.info("sala", "entrou", { nome: "ana" });
    const b = registro.error("servidor", "falhou");
    assert.deepEqual(a, { id: 1, quando: 1000, nivel: "info", origem: "sala", mensagem: "entrou", dados: { nome: "ana" } });
    assert.equal(b.id, 2);
    assert.equal(b.nivel, "erro");
    assert.deepEqual(registro.recent().map((e) => e.id), [1, 2]);
  });

  it("keeps only the capacity: the oldest leaves", () => {
    const registro = createLog({ capacity: 3 });
    for (let i = 1; i <= 5; i++) registro.info("x", `m${i}`);
    assert.deepEqual(registro.recent().map((e) => e.mensagem), ["m3", "m4", "m5"]);
  });

  it("filters by level, text (in any field) and 'after'; limit takes the newest", () => {
    const registro = createLog();
    registro.info("sala", "ana entrou", { sala: "PATIO" });
    registro.warning("turn", "lento");
    registro.error("sala", "bia caiu");
    assert.deepEqual(registro.recent({ nivel: "aviso" }).map((e) => e.mensagem), ["lento", "bia caiu"]);
    assert.deepEqual(registro.recent({ busca: "PATIO" }).map((e) => e.mensagem), ["ana entrou"]);
    assert.deepEqual(registro.recent({ busca: "BIA" }).map((e) => e.mensagem), ["bia caiu"]);
    assert.deepEqual(registro.recent({ depoisDe: 2 }).map((e) => e.id), [3]);
    assert.deepEqual(registro.recent({ limite: 2 }).map((e) => e.id), [2, 3]);
  });

  it("subscribers receive each new event until they stop", () => {
    const registro = createLog();
    const vistos = [];
    const stop = registro.subscribe((e) => vistos.push(e.mensagem));
    registro.info("x", "um");
    stop();
    registro.info("x", "dois");
    assert.deepEqual(vistos, ["um"]);
  });

  it("data that does not become JSON does not bring down the log", () => {
    const registro = createLog();
    const circular = {};
    circular.eu = circular;
    assert.doesNotThrow(() => registro.info("x", "ciclo", circular));
    assert.equal(registro.recent().length, 1);
  });

  it("captures the console (and still writes to it) and then restores it", () => {
    const escritos = [];
    const falso = { log: (...a) => escritos.push(["log", ...a]), warn: (...a) => escritos.push(["warn", ...a]), error: (...a) => escritos.push(["error", ...a]) };
    const original = { ...falso };
    const registro = createLog();
    const restaurar = registro.captureConsole(falso);
    falso.log("olá %s", "mundo");
    falso.warn("atenção");
    falso.error(new Error("quebrou"));
    assert.deepEqual(registro.recent().map((e) => [e.nivel, e.origem]), [["info", "console"], ["aviso", "console"], ["erro", "console"]]);
    assert.equal(registro.recent()[0].mensagem, "olá mundo");
    assert.match(registro.recent()[2].mensagem, /quebrou/);
    assert.equal(escritos.length, 3);
    restaurar();
    assert.equal(falso.log, original.log);
  });

  it("with persistence: loads history, continues numbering and writes in batches", async () => {
    const gravados = [];
    const sink = {
      load: async () => [{ id: 7, quando: 1, nivel: "info", origem: "x", mensagem: "de antes", dados: null }],
      write: async (lote) => gravados.push(...lote),
    };
    const registro = createLog();
    registro.info("x", "antes do banco"); // born in memory, before the database opens
    await registro.usePersistence(sink);
    registro.info("x", "depois");
    await registro.flush();
    assert.deepEqual(registro.recent().map((e) => [e.id, e.mensagem]), [[7, "de antes"], [8, "antes do banco"], [9, "depois"]]);
    assert.deepEqual(gravados.map((e) => e.id), [8, 9], "the history was already in the database; only the new one is written");
    registro.close();
  });

  it("a write failure does not bring down the log or lose the in-memory ring", async () => {
    const registro = createLog();
    await registro.usePersistence({ load: async () => [], write: async () => { throw new Error("banco fora"); } });
    registro.info("x", "segue");
    await assert.doesNotReject(() => registro.flush());
    assert.deepEqual(registro.recent().map((e) => e.mensagem), ["segue"]);
    registro.close();
  });
});
