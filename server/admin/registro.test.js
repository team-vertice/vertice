import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { criarRegistro } from "./registro.js";

describe("registro de eventos", () => {
  it("guarda nível, origem, mensagem e dados, com número crescente", () => {
    const registro = criarRegistro({ agora: () => 1000 });
    const a = registro.info("sala", "entrou", { nome: "ana" });
    const b = registro.erro("servidor", "falhou");
    assert.deepEqual(a, { id: 1, quando: 1000, nivel: "info", origem: "sala", mensagem: "entrou", dados: { nome: "ana" } });
    assert.equal(b.id, 2);
    assert.equal(b.nivel, "erro");
    assert.deepEqual(registro.recentes().map((e) => e.id), [1, 2]);
  });

  it("só guarda a capacidade: o mais antigo sai", () => {
    const registro = criarRegistro({ capacidade: 3 });
    for (let i = 1; i <= 5; i++) registro.info("x", `m${i}`);
    assert.deepEqual(registro.recentes().map((e) => e.mensagem), ["m3", "m4", "m5"]);
  });

  it("filtra por nível, por texto (em qualquer campo) e por 'depois de'; limite pega os mais novos", () => {
    const registro = criarRegistro();
    registro.info("sala", "ana entrou", { sala: "PATIO" });
    registro.aviso("turn", "lento");
    registro.erro("sala", "bia caiu");
    assert.deepEqual(registro.recentes({ nivel: "aviso" }).map((e) => e.mensagem), ["lento", "bia caiu"]);
    assert.deepEqual(registro.recentes({ busca: "PATIO" }).map((e) => e.mensagem), ["ana entrou"]);
    assert.deepEqual(registro.recentes({ busca: "BIA" }).map((e) => e.mensagem), ["bia caiu"]);
    assert.deepEqual(registro.recentes({ depoisDe: 2 }).map((e) => e.id), [3]);
    assert.deepEqual(registro.recentes({ limite: 2 }).map((e) => e.id), [2, 3]);
  });

  it("quem assina recebe cada evento novo até parar", () => {
    const registro = criarRegistro();
    const vistos = [];
    const parar = registro.assinar((e) => vistos.push(e.mensagem));
    registro.info("x", "um");
    parar();
    registro.info("x", "dois");
    assert.deepEqual(vistos, ["um"]);
  });

  it("dados que não viram JSON não derrubam o registro", () => {
    const registro = criarRegistro();
    const circular = {};
    circular.eu = circular;
    assert.doesNotThrow(() => registro.info("x", "ciclo", circular));
    assert.equal(registro.recentes().length, 1);
  });

  it("captura o console (e ainda o escreve) e depois restaura", () => {
    const escritos = [];
    const falso = { log: (...a) => escritos.push(["log", ...a]), warn: (...a) => escritos.push(["warn", ...a]), error: (...a) => escritos.push(["error", ...a]) };
    const original = { ...falso };
    const registro = criarRegistro();
    const restaurar = registro.capturarConsole(falso);
    falso.log("olá %s", "mundo");
    falso.warn("atenção");
    falso.error(new Error("quebrou"));
    assert.deepEqual(registro.recentes().map((e) => [e.nivel, e.origem]), [["info", "console"], ["aviso", "console"], ["erro", "console"]]);
    assert.equal(registro.recentes()[0].mensagem, "olá mundo");
    assert.match(registro.recentes()[2].mensagem, /quebrou/);
    assert.equal(escritos.length, 3);
    restaurar();
    assert.equal(falso.log, original.log);
  });

  it("com persistência: carrega o histórico, continua a numeração e grava em lote", async () => {
    const gravados = [];
    const sink = {
      carregar: async () => [{ id: 7, quando: 1, nivel: "info", origem: "x", mensagem: "de antes", dados: null }],
      gravar: async (lote) => gravados.push(...lote),
    };
    const registro = criarRegistro();
    registro.info("x", "antes do banco"); // born in memory, before the database opens
    await registro.usarPersistencia(sink);
    registro.info("x", "depois");
    await registro.esvaziar();
    assert.deepEqual(registro.recentes().map((e) => [e.id, e.mensagem]), [[7, "de antes"], [8, "antes do banco"], [9, "depois"]]);
    assert.deepEqual(gravados.map((e) => e.id), [8, 9], "o histórico já estava no banco; só o novo é gravado");
    registro.encerrar();
  });

  it("falha ao gravar não derruba o registro nem perde o anel em memória", async () => {
    const registro = criarRegistro();
    await registro.usarPersistencia({ carregar: async () => [], gravar: async () => { throw new Error("banco fora"); } });
    registro.info("x", "segue");
    await assert.doesNotReject(() => registro.esvaziar());
    assert.deepEqual(registro.recentes().map((e) => e.mensagem), ["segue"]);
    registro.encerrar();
  });
});
