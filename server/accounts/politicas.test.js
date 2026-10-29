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
} from "./politicas.js";

describe("rotas HTTP", () => {
  it("/api desconhecida é 404, nunca o index do SPA", () => {
    assert.equal(politicaHttp("GET", "/api/nao-existe").acesso, "inexistente");
    assert.equal(politicaHttp("POST", "/api/logs").acesso, "inexistente");
  });

  it("as rotas públicas continuam públicas", () => {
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

  it("prefixos dos módulos são delegados, não viram 404 do SPA", () => {
    assert.equal(politicaHttp("GET", "/chat/outra-coisa").acesso, "modulo");
    assert.equal(politicaHttp("POST", "/efeitos/abc").acesso, "modulo");
  });

  it("a matriz HTTP é enumerável (teste de cobertura)", () => {
    assert.ok(ROTAS_CONHECIDAS.length >= 6);
  });
});

describe("mensagens WebSocket", () => {
  it("toda mensagem conhecida tem política", () => {
    for (const tipo of MENSAGENS_CONHECIDAS)
      assert.ok(MENSAGENS[tipo], `sem política: ${tipo}`);
  });

  it("mensagem desconhecida é negada", () => {
    const decisao = autorizarMensagem({ name: "marina" }, { type: "hack" });
    assert.equal(decisao.negado, true);
  });

  it("entrada é pública; sala exige identidade", () => {
    assert.equal(autorizarMensagem({}, { type: "login" }).negado, false);
    assert.equal(autorizarMensagem({}, { type: "join-room" }).negado, true);
    assert.equal(
      autorizarMensagem({ name: "marina" }, { type: "join-room" }).negado,
      false,
    );
  });

  it("no modo local (sem contas) cargo não é barrado por permissão", () => {
    assert.equal(
      autorizarMensagem({ name: "marina" }, { type: "cargo:criar" }).negado,
      false,
    );
  });

  it("no modo servidor a permissão é exigida", () => {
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

  it("o Dono passa por qualquer permissão", () => {
    const decisao = autorizarMensagem(
      { name: "dono", conta: { permissoes: [], dono: true } },
      { type: "cargo:remover" },
      { contas: { pode: () => false } },
    );
    assert.equal(decisao.negado, false);
  });
});
