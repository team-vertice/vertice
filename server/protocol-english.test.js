import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fromEnglish, toEnglish } from "./protocol-english.js";

const catalog = [
  { chave: "acessar", rotulo: "Ver", descricao: "Ver a sala", categoria: "geral" },
];

describe("English moderation wire", () => {
  it("accepts the English actions and targets", () => {
    const internal = fromEnglish({
      type: "moderation:user",
      action: "mute",
      target: { id: "p1", accountId: "a1", name: "Ana", tag: "ana" },
      value: false,
      reason: "spam",
    });
    assert.equal(internal.type, "moderacao:usuario");
    assert.equal(internal.acao, "mutar");
    assert.deepEqual(internal.alvo, { id: "p1", contaId: "a1", tag: "ana", nome: "Ana" });
    assert.equal(internal.valor, false);
    assert.equal(internal.motivo, "spam");
  });

  it("announces the state and the result in English", () => {
    assert.deepEqual(toEnglish({ type: "moderacao:estado", mudo: true, surdo: false }), {
      type: "moderation:state",
      muted: true,
      deafened: false,
    });
    assert.deepEqual(
      toEnglish({
        type: "moderacao:resultado",
        acao: "banir",
        ok: true,
        alvo: "Ana",
        alvoTipo: "tag",
        valor: true,
        removidas: 2,
        efeitos: 1,
      }),
      {
        type: "moderation:result",
        action: "ban",
        ok: true,
        target: "Ana",
        targetType: "tag",
        value: true,
        removed: 2,
        effects: 1,
      },
    );
  });
});

describe("English roles", () => {
  it("uses the canonical role name", () => {
    const roles = toEnglish({
      type: "cargo:lista",
      cargos: [{ id: "dj", nome: "DJ", cor: "#fff", posicao: 1, permissoes: [], sistema: false }],
      meuCargoMaximo: 1,
    });
    assert.equal(roles.roles[0].name, "DJ");
    assert.equal(roles.roles[0].roleName, undefined);
  });
});
