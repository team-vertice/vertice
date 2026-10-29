// Login with Google via ID Token (Google Identity Services). The server does not guard
// client_secret: only checks the JWT signed by Google against the JWKS public, the public
// (client_id) and the nonce that he himself emitted.
import { createRemoteJWKSet, jwtVerify } from "jose";

const JWKS_DO_GOOGLE = new URL(
  "https://www.googleapis.com/oauth2/v3/certs",
);

/**
 * @param {object} opcoes
 * @param {string} opcoes.clientId   GOOGLE_CLIENT_ID (public)
 * @param {object} [opcoes.jwks]     JWKS alternative (tests)
 * @param {Function} [opcoes.agora]  injectable clock
 */
export function criarVerificadorGoogle({
  clientId,
  jwks,
  agora = Date.now,
} = {}) {
  if (!clientId) return null;
  const keys = jwks ?? createRemoteJWKSet(JWKS_DO_GOOGLE);

  /**
   * @param {string} credencial ID token devolvido pelo GIS
   * @param {object} [opcoes]
   * @param {string} [opcoes.nonceEsperado]
   */
  return async function verificar(credencial, { nonceEsperado } = {}) {
    const { payload } = await jwtVerify(String(credencial ?? ""), keys, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: clientId,
      algorithms: ["RS256"],
      clockTolerance: 30,
      currentDate: new Date(agora()),
    });

    if (!payload.sub) throw new Error("token sem identificador");
    if (payload.email_verified !== true && payload.email_verified !== "true")
      throw new Error("e-mail não verificado");
    if (nonceEsperado && payload.nonce !== nonceEsperado)
      throw new Error("desafio não confere");

    return {
      sujeito: String(payload.sub),
      email: String(payload.email ?? "").trim().toLowerCase() || null,
      nome: String(payload.name ?? "").trim() || null,
    };
  };
}
