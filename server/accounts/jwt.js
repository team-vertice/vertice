// Vértice JWT. HS256 with the server secret; keys separated by HKDF for access and
// for the Google challenge, so a token from one context never works in the other.
// The `sid` links the token to the database session; `tv` (token version)
// invalidates everything at once when the password changes.
import { hkdfSync, randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";

const ISSUER = "vertice";
const AUD_ACCESS = "vertice:acesso";
const AUD_CHALLENGE = "vertice:desafio";
// Bot session: its own audience, so a bot token never works as a person token (and
// vice versa).
const AUD_BOT = "vertice:bot";
const MIN_SECRET_LENGTH = 32;

function derive(secret, context) {
  const bytes = hkdfSync(
    "sha256",
    Buffer.from(String(secret), "utf8"),
    Buffer.from("vertice-contas", "utf8"),
    Buffer.from(context, "utf8"),
    32,
  );
  return new Uint8Array(bytes);
}

export function createJwt({ secret, now = Date.now, issuer = ISSUER }) {
  if (!secret || String(secret).length < MIN_SECRET_LENGTH)
    throw new Error(
      `VERTICE_JWT_SEGREDO must be at least ${MIN_SECRET_LENGTH} characters long.`,
    );

  const accessKey = derive(secret, AUD_ACCESS);
  const challengeKey = derive(secret, AUD_CHALLENGE);
  const botKey = derive(secret, AUD_BOT);

  async function sign({ audience, key, data, ttlMs }) {
    const nowInSeconds = Math.floor(now() / 1000);
    return new SignJWT(data)
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt(nowInSeconds)
      .setExpirationTime(
        nowInSeconds + Math.max(1, Math.ceil(Number(ttlMs) / 1000)),
      )
      .setJti(randomUUID())
      .sign(key);
  }

  const options = (audience) => ({
    issuer,
    audience,
    algorithms: ["HS256"],
    clockTolerance: 30,
    currentDate: new Date(now()),
  });

  return {
    signAccess({
      accountId = null,
      sid,
      role,
      username,
      owner = false,
      tv = 0,
      ttlMs,
    }) {
      return sign({
        audience: AUD_ACCESS,
        key: accessKey,
        ttlMs,
        data: {
          ...(accountId ? { sub: accountId } : {}),
          sid,
          papel: role,
          usuario: username,
          dono: Boolean(owner),
          tv: Number(tv) || 0,
        },
      });
    },

    async verifyAccess(token) {
      const { payload } = await jwtVerify(
        String(token ?? ""),
        accessKey,
        options(AUD_ACCESS),
      );
      if (!payload.sid) throw new Error("token without session");
      if (payload.papel !== "conta" && payload.papel !== "convidado")
        throw new Error("invalid role");
      return payload;
    },

    signChallenge({ nonce, ttlMs }) {
      return sign({
        audience: AUD_CHALLENGE,
        key: challengeKey,
        ttlMs,
        data: { nonce: String(nonce) },
      });
    },

    async verifyChallenge(token) {
      const { payload } = await jwtVerify(
        String(token ?? ""),
        challengeKey,
        options(AUD_CHALLENGE),
      );
      if (!payload.nonce) throw new Error("challenge without nonce");
      return payload;
    },

    /**
     * Bot session: `sub` is the bot id and `tv` invalidates everything when rotating the
     * token.
     */
    signBot({ botId, tv = 0, ttlMs }) {
      return sign({
        audience: AUD_BOT,
        key: botKey,
        ttlMs,
        data: { sub: String(botId), papel: "bot", tv: Number(tv) || 0 },
      });
    },

    async verifyBot(token) {
      const { payload } = await jwtVerify(
        String(token ?? ""),
        botKey,
        options(AUD_BOT),
      );
      if (!payload.sub || payload.papel !== "bot")
        throw new Error("invalid bot session");
      return payload;
    },
  };
}
