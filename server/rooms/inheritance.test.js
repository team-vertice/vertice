// Group inheritance rule: which exception applies in each room. Pure — no socket,
// no database — because it is the part that must be right on every path.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { groupOfRoom, effectivePermissions } from "./inheritance.js";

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

describe("group permission inheritance", () => {
  it("finds the room's group; without a group, null", () => {
    assert.equal(groupOfRoom(LAYOUT, "patio")?.id, "g-voz");
    assert.equal(groupOfRoom(LAYOUT, "ESTUDIO")?.id, "g-texto");
    assert.equal(groupOfRoom(LAYOUT, "VARANDA"), null);
    assert.equal(groupOfRoom(LAYOUT, "NAOEXISTE"), null);
    assert.equal(groupOfRoom(null, "PATIO"), null);
  });

  it("without inheritance, only the room's exceptions apply", () => {
    const room = { code: "PATIO", permissoes: { "conta:c1": { conversar: "permitir" } } };
    assert.deepEqual(effectivePermissions(room, LAYOUT), {
      "conta:c1": { conversar: "permitir" },
    });
  });

  it("with inheritance, the group comes in underneath", () => {
    const room = { code: "PATIO", herdaGrupo: true, permissoes: {} };
    assert.deepEqual(effectivePermissions(room, LAYOUT), {
      "@all": { acessar: "negar", conversar: "negar" },
    });
  });

  it("the room exception beats the group's, key by key", () => {
    const room = {
      code: "PATIO",
      herdaGrupo: true,
      // The room grants access to @all, but says nothing about talking.
      permissoes: { "@all": { acessar: "permitir" } },
    };
    assert.deepEqual(effectivePermissions(room, LAYOUT), {
      "@all": { acessar: "permitir", conversar: "negar" },
    });
  });

  it("a target only the room has still applies, and vice versa", () => {
    const room = {
      code: "PATIO",
      herdaGrupo: true,
      permissoes: { "cargo:mod": { acessar: "permitir" } },
    };
    const effective = effectivePermissions(room, LAYOUT);
    assert.deepEqual(effective["cargo:mod"], { acessar: "permitir" });
    assert.deepEqual(effective["@all"], { acessar: "negar", conversar: "negar" });
  });

  it("a group without exceptions changes nothing; a room outside a group neither", () => {
    assert.deepEqual(
      effectivePermissions(
        { code: "ESTUDIO", herdaGrupo: true, permissoes: { "@all": { acessar: "negar" } } },
        LAYOUT,
      ),
      { "@all": { acessar: "negar" } },
    );
    assert.deepEqual(
      effectivePermissions(
        { code: "VARANDA", herdaGrupo: true, permissoes: { "@all": { acessar: "negar" } } },
        LAYOUT,
      ),
      { "@all": { acessar: "negar" } },
    );
  });

  it("garbage in the group and the room does not become an exception", () => {
    const room = {
      code: "PATIO",
      herdaGrupo: true,
      permissoes: { "@all": { acessar: "talvez" }, "alvo:torto": { acessar: "negar" } },
    };
    assert.deepEqual(effectivePermissions(room, {
      grupos: [{ id: "g", nome: "G", salas: ["PATIO"], permissoes: { "@all": { nope: 1 } } }],
      soltas: [],
    }), {});
  });
});
