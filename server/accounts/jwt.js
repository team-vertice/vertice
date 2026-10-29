// Vértice JWT. HS256 with the server secret; keys separated by HKDF for access and
// for the Google challenge, so a token from one context never works in the other.
// The `sid` links the token to the database session; `tv` (token version)
// invalidates everything at once when the password changes.
import { hkdfSync, randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";

const EMISSOR = "vertice";
const AUD_ACESSO = "vertice:acesso";
const AUD_DESAFIO = "vertice:desafio";
// Bot session: its own audience, so a bot token never works as a person token (and
// vice versa).
const AUD_BOT = "vertice:bot";
const TAMANHO_MINIMO_DO_SEGREDO = 32;

function derivar(secret, contexto) {
  const bytes = hkdfSync(
    "sha256",
    Buffer.from(String(secret), "utf8"),
    Buffer.from("vertice-contas", "utf8"),
    Buffer.from(contexto, "utf8"),
    32,
  );
  return new Uint8Array(bytes);
}

export function criarJwt({ segredo, agora = Date.now, emissor = EMISSOR }) {
  if (!segredo || String(segredo).length < TAMANHO_MINIMO_DO_SEGREDO)
    throw new Error(
      `VERTICE_JWT_SEGREDO precisa ter ${TAMANHO_MINIMO_DO_SEGREDO} caracteres ou mais.`,
    );

  const chaveDeAcesso = derivar(segredo, AUD_ACESSO);
  const chaveDeDesafio = derivar(segredo, AUD_DESAFIO);
  const chaveDeBot = derivar(segredo, AUD_BOT);

  async function assinar({ audiencia, chave, dados, ttlMs }) {
    const agoraEmSegundos = Math.floor(agora() / 1000);
    return new SignJWT(dados)
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer(emissor)
      .setAudience(audiencia)
      .setIssuedAt(agoraEmSegundos)
      .setExpirationTime(
        agoraEmSegundos + Math.max(1, Math.ceil(Number(ttlMs) / 1000)),
      )
      .setJti(randomUUID())
      .sign(chave);
  }

  const opcoes = (audiencia) => ({
    issuer: emissor,
    audience: audiencia,
    algorithms: ["HS256"],
    clockTolerance: 30,
    currentDate: new Date(agora()),
  });

  return {
    assinarAcesso({
      contaId = null,
      sid,
      papel,
      usuario,
      dono = false,
      tv = 0,
      ttlMs,
    }) {
      return assinar({
        audiencia: AUD_ACESSO,
        chave: chaveDeAcesso,
        ttlMs,
        dados: {
          ...(contaId ? { sub: contaId } : {}),
          sid,
          papel,
          usuario,
          dono: Boolean(dono),
          tv: Number(tv) || 0,
        },
      });
    },

    async verificarAcesso(token) {
      const { payload } = await jwtVerify(
        String(token ?? ""),
        chaveDeAcesso,
        opcoes(AUD_ACESSO),
      );
      if (!payload.sid) throw new Error("token sem sessão");
      if (payload.papel !== "conta" && payload.papel !== "convidado")
        throw new Error("papel inválido");
      return payload;
    },

    assinarDesafio({ nonce, ttlMs }) {
      return assinar({
        audiencia: AUD_DESAFIO,
        chave: chaveDeDesafio,
        ttlMs,
        dados: { nonce: String(nonce) },
      });
    },

    async verificarDesafio(token) {
      const { payload } = await jwtVerify(
        String(token ?? ""),
        chaveDeDesafio,
        opcoes(AUD_DESAFIO),
      );
      if (!payload.nonce) throw new Error("desafio sem nonce");
      return payload;
    },

    /**
     * Bot session: `sub` is the bot id and `tv` invalidates everything when rotating the
     * token.
     */
    assinarBot({ botId, tv = 0, ttlMs }) {
      return assinar({
        audiencia: AUD_BOT,
        chave: chaveDeBot,
        ttlMs,
        dados: { sub: String(botId), papel: "bot", tv: Number(tv) || 0 },
      });
    },

    async verificarBot(token) {
      const { payload } = await jwtVerify(
        String(token ?? ""),
        chaveDeBot,
        opcoes(AUD_BOT),
      );
      if (!payload.sub || payload.papel !== "bot")
        throw new Error("sessão de bot inválida");
      return payload;
    },
  };
}
