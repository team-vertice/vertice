// Cryptographic identity of the server installation.
//
// The URL is only where the server is today; it is not who the server is. A
// domain can change, a reverse proxy can be added, and the same community can
// move to another host. The private key and the server id stay the same, so
// clients, account links and invites can recognize the server across those
// moves.
//
// The key is generated once and stored beside the data. Losing it means losing
// the identity (and the trust clients had in it), so it belongs in the backup.
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  sign,
  verify as verifySignature,
} from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const KEY_FILE = "host-identity.json";

function base32(bytes, length) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
      if (length && output.length >= length) return output.slice(0, length);
    }
  }
  if (bits > 0 && (!length || output.length < length))
    output += ALPHABET[(value << (5 - bits)) & 31];
  return length ? output.slice(0, length) : output;
}

function compactId(length = 10) {
  // 50 bits: enough to make a targeted collision impractical and short enough
  // to live in a URL or a backup file without ceremony.
  return `srv_${base32(randomBytes(16), length)}`;
}

function fingerprintOf(publicKey) {
  const der = publicKey.export({ type: "spki", format: "der" });
  const digest = createHash("sha256").update(der).digest();
  const encoded = base32(digest, 32);
  return `srv1-${encoded.match(/.{1,4}/g).join("-")}`;
}

function canonical(payload) {
  return Buffer.from(JSON.stringify(payload), "utf8");
}

function publicPayload(record, { name, official, url, now }) {
  return {
    version: 1,
    server_id: record.server_id,
    name: String(name ?? record.name ?? "Vértice").slice(0, 80),
    official: Boolean(official),
    url: url ?? null,
    public_key: record.public_key,
    fingerprint: record.fingerprint,
    key_history: record.key_history ?? [],
    issued_at: now(),
  };
}

/**
 * Loads the key pair, generating it on first boot.
 *
 * `folder` is the server data folder. `name` and `official` are presentation /
 * policy fields. The caller can pass `official` to `doc()` to decide the role
 * from the request's public URL; the default is used when no override is given.
 */
export function createHostIdentity({
  folder,
  name = null,
  official = false,
  now = Date.now,
} = {}) {
  if (!folder) throw new Error("createHostIdentity needs a data folder.");
  mkdirSync(folder, { recursive: true });
  const file = join(folder, KEY_FILE);
  let record = null;

  if (existsSync(file)) {
    try {
      const parsed = JSON.parse(readFileSync(file, "utf8"));
      if (parsed?.server_id && parsed?.public_key && parsed?.private_key)
        record = parsed;
    } catch {
      // A corrupt key file must not be silently replaced: that would change the
      // server identity without anyone noticing. Fail loudly instead.
      throw new Error(`Host identity at ${file} is unreadable.`);
    }
  }

  if (!record) {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    record = {
      version: 1,
      server_id: compactId(),
      public_key: publicKey.export({ type: "spki", format: "pem" }),
      private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
      fingerprint: fingerprintOf(publicKey),
      name: String(name ?? "Vértice").slice(0, 80),
      created_at: now(),
      key_history: [],
    };
    writeFileSync(file, JSON.stringify(record, null, 2), { mode: 0o600 });
  }

  const publicKey = record.public_key;
  const privateKey = record.private_key;

  function doc(url = null, { official: officialOverride } = {}) {
    const isOfficial =
      officialOverride === undefined ? official : officialOverride;
    const payload = publicPayload(record, {
      name,
      official: Boolean(isOfficial),
      url,
      now,
    });
    const signature = sign(null, canonical(payload), privateKey).toString(
      "base64url",
    );
    return { ...payload, signature };
  }

  return {
    /** Stable identity used by links, invites and account records. */
    get serverId() {
      return record.server_id;
    },
    get fingerprint() {
      return record.fingerprint;
    },
    get name() {
      return String(name ?? record.name ?? "Vértice");
    },
    get official() {
      return Boolean(official);
    },
    /** Public document served at /.well-known/vertice-server. */
    doc,
    /**
     * Short-lived proof that this server vouches for a central identity to a
     * specific target server. The audience is the target's server_id, so the
     * token cannot be replayed against another community.
     */
    linkToken({
      issuerUrl,
      audience,
      subject,
      username,
      name,
      picture = null,
      ttlMs = 2 * 60 * 1000,
    }) {
      const payload = {
        version: 1,
        iss: issuerUrl,
        iss_id: record.server_id,
        aud: audience,
        sub: subject,
        username,
        name,
        picture,
        iat: now(),
        exp: now() + ttlMs,
        jti: randomUUID(),
      };
      const signature = sign(null, canonical(payload), privateKey).toString(
        "base64url",
      );
      const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
        "base64url",
      );
      return { token: `${encoded}.${signature}`, payload };
    },
    /** Public half, safe to log or expose. */
    info(url = null) {
      return doc(url);
    },
  };
}

/** Verifies a document produced by `doc()`. Exposed for clients/tests. */
export function verifyHostDocument(document) {
  if (!document?.signature || !document?.public_key) return false;
  const { signature, ...payload } = document;
  try {
    return verifySignature(
      null,
      canonical(payload),
      document.public_key,
      Buffer.from(signature, "base64url"),
    );
  } catch {
    return false;
  }
}

/**
 * Verifies a link token against the issuer's public key and the target server.
 * Returns the payload or null. The caller still decides whether the issuer is
 * trusted (allowlist).
 */
export function verifyLinkToken(
  token,
  publicKey,
  { audience, now = Date.now() } = {},
) {
  if (typeof token !== "string" || !publicKey) return null;
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!payload || typeof payload !== "object") return null;
  if (payload.exp && Number(payload.exp) <= now) return null;
  if (audience && payload.aud !== audience) return null;
  try {
    const ok = verifySignature(
      null,
      canonical(payload),
      publicKey,
      Buffer.from(signature, "base64url"),
    );
    return ok ? payload : null;
  } catch {
    return null;
  }
}
