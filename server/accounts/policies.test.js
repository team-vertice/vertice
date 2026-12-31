// Route coverage: every route and every known message has policy, and the central guard denies
// what is not in the matrix.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  MESSAGES,
  KNOWN_MESSAGES,
  KNOWN_ROUTES,
  authorizeMessage,
  httpPolicy,
} from "./policies.js";

describe("HTTP routes", () => {
  it("unknown /api is 404, never the SPA index", () => {
    assert.equal(httpPolicy("GET", "/api/nao-existe").acesso, "inexistente");
    assert.equal(httpPolicy("POST", "/api/logs").acesso, "inexistente");
  });

  it("public routes stay public", () => {
    assert.equal(httpPolicy("GET", "/efeitos/abc").acesso, "publico");
    assert.equal(httpPolicy("GET", "/").acesso, "publico");
    assert.equal(httpPolicy("GET", "/api/home").acesso, "publico");
    assert.equal(httpPolicy("GET", "/api/releases").acesso, "publico");
    assert.equal(httpPolicy("PUT", "/api/home").acesso, "jwt");
    assert.equal(httpPolicy("POST", "/api/home/asset").acesso, "jwt");
    assert.equal(httpPolicy("GET", "/api/apps").acesso, "publico");
    assert.equal(httpPolicy("GET", "/api/apps/recent").acesso, "publico");
    assert.equal(httpPolicy("GET", "/api/apps/official").acesso, "publico");
    assert.equal(
      httpPolicy("GET", "/api/apps/storage/ourtuber/playlist").acesso,
      "jwt",
    );
    assert.equal(
      httpPolicy("PUT", "/api/apps/storage/ourtuber/playlist").acesso,
      "jwt",
    );
    assert.equal(
      httpPolicy("DELETE", "/api/apps/storage/ourtuber/playlist").acesso,
      "jwt",
    );
    assert.equal(httpPolicy("GET", "/api/apps/trivia/reviews").acesso, "publico");
    assert.equal(httpPolicy("POST", "/api/apps/trivia/reviews").acesso, "jwt");
    assert.equal(httpPolicy("POST", "/api/apps/trivia/reports").acesso, "jwt");
    assert.equal(httpPolicy("POST", "/api/apps").acesso, "jwt");
    assert.equal(httpPolicy("GET", "/api/apps/submissions").acesso, "jwt");
    assert.equal(httpPolicy("POST", "/api/apps/trivia/approve").acesso, "jwt");
    assert.equal(httpPolicy("PATCH", "/api/apps/trivia").acesso, "jwt");
    assert.equal(httpPolicy("DELETE", "/api/apps/trivia").acesso, "jwt");
    assert.equal(httpPolicy("GET", "/api/apps/unknown/path").acesso, "modulo");
  });

  it("uploads require JWT and chat downloads use a signature", () => {
    assert.equal(httpPolicy("POST", "/chat/arquivos").acesso, "jwt");
    assert.equal(httpPolicy("POST", "/efeitos").acesso, "jwt");
    assert.equal(httpPolicy("GET", "/chat/arquivos/abc").acesso, "assinatura");
  });

  it("module prefixes are delegated, not turned into an SPA 404", () => {
    assert.equal(httpPolicy("GET", "/chat/outra-coisa").acesso, "modulo");
    assert.equal(httpPolicy("POST", "/efeitos/abc").acesso, "modulo");
  });

  it("the HTTP matrix is enumerable (coverage test)", () => {
    assert.ok(KNOWN_ROUTES.length >= 6);
  });
});

describe("WebSocket messages", () => {
  it("every known message has a policy", () => {
    for (const kind of KNOWN_MESSAGES)
      assert.ok(MESSAGES[kind], `no policy: ${kind}`);
  });

  it("an unknown message is denied", () => {
    const decision = authorizeMessage({ name: "marina" }, { type: "hack" });
    assert.equal(decision.negado, true);
  });

  it("entry is public; the room requires identity", () => {
    assert.equal(authorizeMessage({}, { type: "login" }).negado, false);
    assert.equal(authorizeMessage({}, { type: "join-room" }).negado, true);
    assert.equal(
      authorizeMessage({ name: "marina" }, { type: "join-room" }).negado,
      false,
    );
  });

  it("in local mode (no accounts), a role is not blocked by permission", () => {
    assert.equal(
      authorizeMessage({ name: "marina" }, { type: "role:create" }).negado,
      false,
    );
  });

  it("in server mode the permission is required", () => {
    const accounts = { pode: () => false };
    const withoutProfile = authorizeMessage(
      { name: "marina", conta: { permissoes: [], dono: false } },
      { type: "role:create" },
      { accounts },
    );
    assert.equal(withoutProfile.negado, true);

    const withProfile = authorizeMessage(
      {
        name: "marina",
        conta: { permissoes: ["gerenciar_cargos"], dono: false },
      },
      { type: "role:create" },
      { accounts },
    );
    assert.equal(withProfile.negado, false);
  });

  it("moving is identity-gated; the handler decides self versus others", () => {
    const message = { type: "move:member", para: "alvo", sala: "VOZ" };
    assert.equal(authorizeMessage({}, message).negado, true);
    // Even without `mover_membros`, the message reaches the handler: moving yourself
    // is allowed, moving someone else is refused there.
    assert.equal(authorizeMessage({ name: "marina" }, message).negado, false);
  });

  it("the Owner passes any permission", () => {
    const decision = authorizeMessage(
      { name: "dono", conta: { permissoes: [], dono: true } },
      { type: "role:remove" },
      { accounts: { can: () => false } },
    );
    assert.equal(decision.negado, false);
  });
});
