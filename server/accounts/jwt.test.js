// Vértice JWT and Google token ID verification (with local JWKS, without network). What is
// proven here is what protects HTTP routes and social login.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SignJWT,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
} from "jose";

import { createGoogleVerifier } from "./google.js";
import { createJwt } from "./jwt.js";

const SECRET = "um-segredo-de-teste-com-mais-de-32-caracteres";

describe("JWT de acesso", () => {
  it("signs and verifies with the expected claims", async () => {
    let now = 1_700_000_000_000;
    const jwt = createJwt({ secret: SECRET, now: () => now });
    const token = await jwt.signAccess({
      accountId: "conta-1",
      sid: "sessao-1",
      role: "conta",
      username: "marina",
      owner: false,
      tv: 3,
      ttlMs: 60_000,
    });
    const payload = await jwt.verifyAccess(token);
    assert.equal(payload.sub, "conta-1");
    assert.equal(payload.sid, "sessao-1");
    assert.equal(payload.papel, "conta");
    assert.equal(payload.usuario, "marina");
    assert.equal(payload.tv, 3);
  });

  it("actually expires", async () => {
    let now = 1_700_000_000_000;
    const jwt = createJwt({ secret: SECRET, now: () => now });
    const token = await jwt.signAccess({
      accountId: "conta-1",
      sid: "sessao-1",
      role: "conta",
      username: "marina",
      ttlMs: 1_000,
    });
    now += 60_000;
    await assert.rejects(() => jwt.verifyAccess(token));
  });

  it("does not accept a challenge as an access token (different audiences)", async () => {
    const jwt = createJwt({ secret: SECRET });
    const challenge = await jwt.signChallenge({
      nonce: "n".repeat(20),
      ttlMs: 60_000,
    });
    await assert.rejects(() => jwt.verifyAccess(challenge));
  });

  it("rejects a short secret", () => {
    assert.throws(() => createJwt({ secret: "short" }), /32 characters/);
  });
});

describe("Google ID token", () => {
  const clientId = "cliente-de-teste.apps.googleusercontent.com";

  async function setup() {
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const jwk = await exportJWK(publicKey);
    const jwks = createLocalJWKSet({
      keys: [{ ...jwk, alg: "RS256", use: "sig", kid: "teste" }],
    });
    const verify = createGoogleVerifier({ clientId, jwks });
    const sign = (values = {}) =>
      new SignJWT({
        email: "marina@exemplo.com",
        email_verified: true,
        nonce: "n".repeat(20),
        name: "Marina",
        ...values,
      })
        .setProtectedHeader({ alg: "RS256", kid: "teste" })
        .setIssuer("https://accounts.google.com")
        .setAudience(clientId)
        .setSubject("google-123")
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);
    return { verificar: verify, assinar: sign };
  }

  it("accepts a valid token and returns the identity", async () => {
    const { verificar: verify, assinar: sign } = await setup();
    const data = await verify(await sign(), {
      nonceEsperado: "n".repeat(20),
    });
    assert.equal(data.sujeito, "google-123");
    assert.equal(data.email, "marina@exemplo.com");
    assert.equal(data.nome, "Marina");
  });

  it("recusa nonce diferente", async () => {
    const { verificar: verify, assinar: sign } = await setup();
    await assert.rejects(async () =>
      verify(await sign(), { nonceEsperado: "outro-nonce" }),
    );
  });

  it("rejects an unverified email", async () => {
    const { verificar: verify, assinar: sign } = await setup();
    await assert.rejects(async () =>
      verify(await sign({ email_verified: false }), {
        nonceEsperado: "n".repeat(20),
      }),
    );
  });

  it("without a client id there is no verifier", () => {
    assert.equal(createGoogleVerifier({ clientId: "" }), null);
  });
});
