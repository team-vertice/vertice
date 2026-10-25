// JWT do Vértice e verificação do ID token do Google (com JWKS local, sem
// rede). O que se prova aqui é o que protege as rotas HTTP e o login social.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SignJWT,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
} from "jose";

import { criarVerificadorGoogle } from "./google.js";
import { criarJwt } from "./jwt.js";

const SEGREDO = "um-segredo-de-teste-com-mais-de-32-caracteres";

describe("JWT de acesso", () => {
  it("assina e verifica com os claims esperados", async () => {
    let agora = 1_700_000_000_000;
    const jwt = criarJwt({ segredo: SEGREDO, agora: () => agora });
    const token = await jwt.assinarAcesso({
      contaId: "conta-1",
      sid: "sessao-1",
      papel: "conta",
      usuario: "marina",
      dono: false,
      tv: 3,
      ttlMs: 60_000,
    });
    const payload = await jwt.verificarAcesso(token);
    assert.equal(payload.sub, "conta-1");
    assert.equal(payload.sid, "sessao-1");
    assert.equal(payload.papel, "conta");
    assert.equal(payload.usuario, "marina");
    assert.equal(payload.tv, 3);
  });

  it("expira de verdade", async () => {
    let agora = 1_700_000_000_000;
    const jwt = criarJwt({ segredo: SEGREDO, agora: () => agora });
    const token = await jwt.assinarAcesso({
      contaId: "conta-1",
      sid: "sessao-1",
      papel: "conta",
      usuario: "marina",
      ttlMs: 1_000,
    });
    agora += 60_000;
    await assert.rejects(() => jwt.verificarAcesso(token));
  });

  it("não aceita um desafio como token de acesso (audiências diferentes)", async () => {
    const jwt = criarJwt({ segredo: SEGREDO });
    const desafio = await jwt.assinarDesafio({
      nonce: "n".repeat(20),
      ttlMs: 60_000,
    });
    await assert.rejects(() => jwt.verificarAcesso(desafio));
  });

  it("recusa segredo curto", () => {
    assert.throws(() => criarJwt({ segredo: "curto" }), /32 caracteres/);
  });
});

describe("Google ID token", () => {
  const clientId = "cliente-de-teste.apps.googleusercontent.com";

  async function montar() {
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const jwk = await exportJWK(publicKey);
    const jwks = createLocalJWKSet({
      keys: [{ ...jwk, alg: "RS256", use: "sig", kid: "teste" }],
    });
    const verificar = criarVerificadorGoogle({ clientId, jwks });
    const assinar = (valores = {}) =>
      new SignJWT({
        email: "marina@exemplo.com",
        email_verified: true,
        nonce: "n".repeat(20),
        name: "Marina",
        ...valores,
      })
        .setProtectedHeader({ alg: "RS256", kid: "teste" })
        .setIssuer("https://accounts.google.com")
        .setAudience(clientId)
        .setSubject("google-123")
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);
    return { verificar, assinar };
  }

  it("aceita um token válido e devolve a identidade", async () => {
    const { verificar, assinar } = await montar();
    const dados = await verificar(await assinar(), {
      nonceEsperado: "n".repeat(20),
    });
    assert.equal(dados.sujeito, "google-123");
    assert.equal(dados.email, "marina@exemplo.com");
    assert.equal(dados.nome, "Marina");
  });

  it("recusa nonce diferente", async () => {
    const { verificar, assinar } = await montar();
    await assert.rejects(async () =>
      verificar(await assinar(), { nonceEsperado: "outro-nonce" }),
    );
  });

  it("recusa e-mail não verificado", async () => {
    const { verificar, assinar } = await montar();
    await assert.rejects(async () =>
      verificar(await assinar({ email_verified: false }), {
        nonceEsperado: "n".repeat(20),
      }),
    );
  });

  it("sem client id não há verificador", () => {
    assert.equal(criarVerificadorGoogle({ clientId: "" }), null);
  });
});
