// Group inheritance rule: which exception applies in each room. Pure — no socket,
// no database — because it is the part that must be right on every path.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { grupoDaSala, permissoesEfetivas } from "./inheritance.js";

const LAYOUT = {
  grupos: [
    {
      id: "g-voz",
      nome: "Salas de voz",
      salas: ["PATIO", "MURAL"],
      permissoes: { "@all": { acessar: "negar", conversar: "negar" } },
    },
    { id: "g-texto", nome: "Texto", salas: ["ESTUDIO"] },
  ],
  soltas: ["VARANDA"],
};

describe("herança das permissões do grupo", () => {
  it("acha o grupo da sala; sem grupo, null", () => {
    assert.equal(grupoDaSala(LAYOUT, "patio")?.id, "g-voz");
    assert.equal(grupoDaSala(LAYOUT, "ESTUDIO")?.id, "g-texto");
    assert.equal(grupoDaSala(LAYOUT, "VARANDA"), null);
    assert.equal(grupoDaSala(LAYOUT, "NAOEXISTE"), null);
    assert.equal(grupoDaSala(null, "PATIO"), null);
  });

  it("sem herança, valem só as exceções da sala", () => {
    const room = { code: "PATIO", permissoes: { "conta:c1": { conversar: "permitir" } } };
    assert.deepEqual(permissoesEfetivas(room, LAYOUT), {
      "conta:c1": { conversar: "permitir" },
    });
  });

  it("com herança, o grupo entra por baixo", () => {
    const room = { code: "PATIO", herdaGrupo: true, permissoes: {} };
    assert.deepEqual(permissoesEfetivas(room, LAYOUT), {
      "@all": { acessar: "negar", conversar: "negar" },
    });
  });

  it("a exceção da sala vence a do grupo, chave por chave", () => {
    const room = {
      code: "PATIO",
      herdaGrupo: true,
      // The room grants access to @all, but says nothing about talking.
      permissoes: { "@all": { acessar: "permitir" } },
    };
    assert.deepEqual(permissoesEfetivas(room, LAYOUT), {
      "@all": { acessar: "permitir", conversar: "negar" },
    });
  });

  it("alvo que só a sala tem continua valendo, e vice-versa", () => {
    const room = {
      code: "PATIO",
      herdaGrupo: true,
      permissoes: { "cargo:mod": { acessar: "permitir" } },
    };
    const efetivas = permissoesEfetivas(room, LAYOUT);
    assert.deepEqual(efetivas["cargo:mod"], { acessar: "permitir" });
    assert.deepEqual(efetivas["@all"], { acessar: "negar", conversar: "negar" });
  });

  it("grupo sem exceções não muda nada; sala fora de grupo também não", () => {
    assert.deepEqual(
      permissoesEfetivas(
        { code: "ESTUDIO", herdaGrupo: true, permissoes: { "@all": { acessar: "negar" } } },
        LAYOUT,
      ),
      { "@all": { acessar: "negar" } },
    );
    assert.deepEqual(
      permissoesEfetivas(
        { code: "VARANDA", herdaGrupo: true, permissoes: { "@all": { acessar: "negar" } } },
        LAYOUT,
      ),
      { "@all": { acessar: "negar" } },
    );
  });

  it("lixo no grupo e na sala não vira exceção", () => {
    const room = {
      code: "PATIO",
      herdaGrupo: true,
      permissoes: { "@all": { acessar: "talvez" }, "alvo:torto": { acessar: "negar" } },
    };
    assert.deepEqual(permissoesEfetivas(room, {
      grupos: [{ id: "g", nome: "G", salas: ["PATIO"], permissoes: { "@all": { nope: 1 } } }],
      soltas: [],
    }), {});
  });
});
