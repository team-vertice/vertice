// Login with Google via ID Token (Google Identity Services). The server does not guard
// client_secret: only checks the JWT signed by Google against the JWKS public, the public
// (client_id) and the nonce that he himself emitted.
import { createRemoteJWKSet, jwtVerify } from "jose";

const GOOGLE_JWKS = new URL(
  "https://www.googleapis.com/oauth2/v3/certs",
);

/**
 * @param {object} opcoes
 * @param {string} opcoes.clientId   GOOGLE_CLIENT_ID (public)
 * @param {object} [opcoes.jwks]     JWKS alternative (tests)
 * @param {Function} [opcoes.agora]  injectable clock
 */
export function createGoogleVerifier({
  clientId,
  jwks,
  now = Date.now,
} = {}) {
  if (!clientId) return null;
  const keys = jwks ?? createRemoteJWKSet(GOOGLE_JWKS);

  /**
   * @param {string} credencial ID token returned by GIS
   * @param {object} [opcoes]
   * @param {string} [opcoes.nonceEsperado]
   */
  return async function verify(credential, { nonceEsperado: expectedNonce } = {}) {
    const { payload } = await jwtVerify(String(credential ?? ""), keys, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: clientId,
      algorithms: ["RS256"],
      clockTolerance: 30,
      currentDate: new Date(now()),
    });

    if (!payload.sub) throw new Error("token sem identificador");
    if (payload.email_verified !== true && payload.email_verified !== "true")
      throw new Error("e-mail não verificado");
    if (expectedNonce && payload.nonce !== expectedNonce)
      throw new Error("desafio não confere");

    return {
      sujeito: String(payload.sub),
      email: String(payload.email ?? "").trim().toLowerCase() || null,
      nome: String(payload.name ?? "").trim() || null,
    };
  };
}
