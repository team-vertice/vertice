// Route coverage: every route and every known message has policy, and the central guard denies
// what is not in the matrix.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  MENSAGENS,
  MENSAGENS_CONHECIDAS,
  ROTAS_CONHECIDAS,
  autorizarMensagem,
  politicaHttp,
} from "./policies.js";

describe("HTTP routes", () => {
  it("unknown /api is 404, never the SPA index", () => {
    assert.equal(politicaHttp("GET", "/api/nao-existe").acesso, "inexistente");
    assert.equal(politicaHttp("POST", "/api/logs").acesso, "inexistente");
  });

  it("public routes stay public", () => {
    assert.equal(politicaHttp("GET", "/api/downloads").acesso, "publico");
    assert.equal(politicaHttp("GET", "/baixar/abc/instalador.exe").acesso, "publico");
    assert.equal(politicaHttp("GET", "/efeitos/abc").acesso, "publico");
    assert.equal(politicaHttp("GET", "/").acesso, "publico");
  });

  it("uploads exigem JWT e downloads do chat usam assinatura", () => {
    assert.equal(politicaHttp("POST", "/chat/arquivos").acesso, "jwt");
    assert.equal(politicaHttp("POST", "/efeitos").acesso, "jwt");
    assert.equal(politicaHttp("GET", "/chat/arquivos/abc").acesso, "assinatura");
  });

  it("module prefixes are delegated, not turned into an SPA 404", () => {
    assert.equal(politicaHttp("GET", "/chat/outra-coisa").acesso, "modulo");
    assert.equal(politicaHttp("POST", "/efeitos/abc").acesso, "modulo");
  });

  it("the HTTP matrix is enumerable (coverage test)", () => {
    assert.ok(ROTAS_CONHECIDAS.length >= 6);
  });
});

describe("WebSocket messages", () => {
  it("every known message has a policy", () => {
    for (const tipo of MENSAGENS_CONHECIDAS)
      assert.ok(MENSAGENS[tipo], `sem política: ${tipo}`);
  });

  it("an unknown message is denied", () => {
    const decisao = autorizarMensagem({ name: "marina" }, { type: "hack" });
    assert.equal(decisao.negado, true);
  });

  it("entry is public; the room requires identity", () => {
    assert.equal(autorizarMensagem({}, { type: "login" }).negado, false);
    assert.equal(autorizarMensagem({}, { type: "join-room" }).negado, true);
    assert.equal(
      autorizarMensagem({ name: "marina" }, { type: "join-room" }).negado,
      false,
    );
  });

  it("in local mode (no accounts), a role is not blocked by permission", () => {
    assert.equal(
      autorizarMensagem({ name: "marina" }, { type: "cargo:criar" }).negado,
      false,
    );
  });

  it("in server mode the permission is required", () => {
    const accounts = { pode: () => false };
    const semPerfil = autorizarMensagem(
      { name: "marina", conta: { permissoes: [], dono: false } },
      { type: "cargo:criar" },
      { contas: accounts },
    );
    assert.equal(semPerfil.negado, true);

    const comPerfil = autorizarMensagem(
      {
        name: "marina",
        conta: { permissoes: ["gerenciar_cargos"], dono: false },
      },
      { type: "cargo:criar" },
      { contas: accounts },
    );
    assert.equal(comPerfil.negado, false);
  });

  it("the Owner passes any permission", () => {
    const decisao = autorizarMensagem(
      { name: "dono", conta: { permissoes: [], dono: true } },
      { type: "cargo:remover" },
      { contas: { pode: () => false } },
    );
    assert.equal(decisao.negado, false);
  });
});
