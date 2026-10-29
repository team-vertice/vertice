// Room Permission Rules: What @all, Role, and Account Do, and Who Passes over the top. Pure
// module — no banks, sockets or HTTP here.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ALVO_TODOS,
  alvoDeCargo,
  alvoDeConta,
  alvoValido,
  limparPermissoesDeSala,
  podeNaSala,
  permissoesResolvidas,
} from "./permissoes-de-sala.js";

const conta = (extra = {}) => ({
  id: "conta-1",
  usuario: "marina",
  dono: false,
  convidado: false,
  cargos: [],
  permissoes: [],
  ...extra,
});

const convidado = () => ({
  id: null,
  usuario: "visita",
  dono: false,
  convidado: true,
  cargos: [],
  permissoes: [],
});

describe("permissões por sala", () => {
  it("sala sem exceções é aberta para todos, inclusive convidado", () => {
    assert.equal(podeNaSala(conta(), {}, "acessar"), true);
    assert.equal(podeNaSala(conta(), {}, "conversar"), true);
    assert.equal(podeNaSala(convidado(), {}, "acessar"), true);
    assert.equal(podeNaSala(null, {}, "acessar"), false);
  });

  it("@all negar fecha a sala para convidado e para quem não tem exceção", () => {
    const permissions = { [ALVO_TODOS]: { acessar: "negar" } };
    assert.equal(podeNaSala(convidado(), permissions, "acessar"), false);
    assert.equal(podeNaSala(conta(), permissions, "acessar"), false);
    // Only the closed key closes: conversation continues as it was.
    assert.equal(podeNaSala(conta(), permissions, "conversar"), true);
  });

  it("cargo com permitir vence o @all fechado", () => {
    const permissions = {
      [ALVO_TODOS]: { acessar: "negar" },
      [alvoDeCargo("membro")]: { acessar: "permitir" },
    };
    assert.equal(
      podeNaSala(conta({ cargos: [{ id: "membro", posicao: 10 }] }), permissions, "acessar"),
      true,
    );
    // Guest has no role: remains outside.
    assert.equal(podeNaSala(convidado(), permissions, "acessar"), false);
  });

  it("cargo com negar fecha para quem tem o cargo", () => {
    const permissions = { [alvoDeCargo("membro")]: { conversar: "negar" } };
    const marina = conta({ cargos: [{ id: "membro", posicao: 10 }] });
    assert.equal(podeNaSala(marina, permissions, "conversar"), false);
    assert.equal(podeNaSala(conta(), permissions, "conversar"), true);
  });

  it("entre dois cargos, permitir vence negar", () => {
    const permissions = {
      [alvoDeCargo("membro")]: { conversar: "negar" },
      [alvoDeCargo("dj")]: { conversar: "permitir" },
    };
    const marina = conta({
      cargos: [
        { id: "membro", posicao: 10 },
        { id: "dj", posicao: 40 },
      ],
    });
    assert.equal(podeNaSala(marina, permissions, "conversar"), true);
  });

  it("a exceção da conta é a última palavra", () => {
    const permissions = {
      [ALVO_TODOS]: { conversar: "negar" },
      [alvoDeCargo("membro")]: { conversar: "permitir" },
      [alvoDeConta("conta-1")]: { conversar: "negar" },
    };
    const marina = conta({ cargos: [{ id: "membro", posicao: 10 }] });
    assert.equal(podeNaSala(marina, permissions, "conversar"), false);

    const liberada = {
      [ALVO_TODOS]: { conversar: "negar" },
      [alvoDeConta("conta-1")]: { conversar: "permitir" },
    };
    assert.equal(podeNaSala(marina, liberada, "conversar"), true);
  });

  it("Dono e Administrador passam por cima das exceções", () => {
    const permissions = { [ALVO_TODOS]: { acessar: "negar", conversar: "negar" } };
    assert.equal(
      podeNaSala(conta({ dono: true }), permissions, "acessar"),
      true,
    );
    assert.equal(
      podeNaSala(conta({ permissoes: ["administrador"] }), permissions, "conversar"),
      true,
    );
  });

  it("o bot passa por cima como o Dono (quem limita é o token)", () => {
    const permissions = {
      [ALVO_TODOS]: { acessar: "negar", conversar: "negar" },
      [alvoDeConta("bot-1")]: { acessar: "negar", conversar: "negar" },
    };
    const perfil = conta({ id: "bot-1", bot: true });
    assert.equal(podeNaSala(perfil, permissions, "acessar"), true);
    assert.equal(podeNaSala(perfil, permissions, "conversar"), true);
    assert.deepEqual(permissoesResolvidas(perfil, permissions), {
      acessar: true,
      conversar: true,
    });
    // Without `bot`, the same account is locked.
    assert.equal(podeNaSala(conta({ id: "bot-1" }), permissions, "acessar"), false);
  });

  it("permissoesResolvidas devolve as duas chaves resolvidas", () => {
    const permissions = { [ALVO_TODOS]: { conversar: "negar" } };
    assert.deepEqual(permissoesResolvidas(conta(), permissions), {
      acessar: true,
      conversar: false,
    });
  });
});

describe("saneamento do mapa de exceções", () => {
  it("descarta alvo, chave e valor desconhecidos", () => {
    const clean = limparPermissoesDeSala({
      [ALVO_TODOS]: { acessar: "permitir", conversar: "talvez", outra: "negar" },
      [alvoDeCargo("membro")]: { conversar: "negar" },
      "cargo:../etc": { acessar: "negar" },
      "usuario:1": { acessar: "negar" },
      nada: "sim",
    });
    assert.deepEqual(clean, {
      [ALVO_TODOS]: { acessar: "permitir" },
      [alvoDeCargo("membro")]: { conversar: "negar" },
    });
  });

  it("exceção que fica só com valores inválidos some", () => {
    assert.deepEqual(
      limparPermissoesDeSala({ [ALVO_TODOS]: { conversar: "não" } }),
      {},
    );
    assert.deepEqual(limparPermissoesDeSala(null), {});
    assert.deepEqual(limparPermissoesDeSala([]), {});
  });

  it("alvoValido aceita @all, cargo e conta", () => {
    assert.equal(alvoValido(ALVO_TODOS), true);
    assert.equal(alvoValido(alvoDeCargo("membro")), true);
    assert.equal(alvoValido(alvoDeConta("1a2b3c")), true);
    assert.equal(alvoValido("cargo:"), false);
    assert.equal(alvoValido("@todos"), false);
  });
});
