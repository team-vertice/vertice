// Account, session, guest and roles rules. Does not know WebSocket or HTTP:
// receives repository, JWT, password hash, and a clock. The transport adapter
// (index.js) is what converts this into messages.
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { USERNAME_PATTERN } from "../../shared/identity.js";
import { NOOP_LOG } from "../logger.js";
import {
  MEMBER_ROLE,
  PERMISSION_KEYS,
  mainRole,
  publicRole,
  validColor,
  expandPermissions,
  cleanRoleName,
  can,
  profilePosition,
} from "./roles.js";
import { normalizeLanguage } from "../config/language.js";
import {
  displayNameKey,
  daysUntil,
  displayNameOf,
  cleanDisplayName,
  nextUsernameChange,
} from "./identity.js";

const CHALLENGE_VALIDITY_MS = 5 * 60 * 1000;
const MAX_CHALLENGES = 10_000;
const MAX_PASSWORD = 200;

export class AccountError extends Error {
  constructor(message, code = "validacao") {
    super(message);
    this.name = "AccountError";
    this.code = code;
    this.codigo = code;
  }
}

const summary = (text) =>
  createHash("sha256").update(String(text)).digest("hex");

/**
 * Token bucket per key: holds repeated attempts without crashing NAT.
 */
function createBucket({ capacity = 8, refillMs = 60_000, now = Date.now }) {
  const buckets = new Map();
  return function consume(key) {
    const instant = now();
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { tokens: capacity, at: instant };
      buckets.set(key, bucket);
    }
    const refills = Math.floor((instant - bucket.at) / refillMs);
    if (refills > 0) {
      bucket.tokens = Math.min(capacity, bucket.tokens + refills);
      bucket.at = instant;
    }
    if (bucket.tokens <= 0) return false;
    bucket.tokens -= 1;
    return true;
  };
}

export function createAccountService({
  repository,
  jwt,
  password,
  google = null,
  config,
  now = Date.now,
  events = NOOP_LOG,
  ids = randomUUID,
}) {
  const allowByIp = createBucket({ capacity: 30, now });
  const allowByIdentity = createBucket({ capacity: 5, now });
  const challenges = new Map();
  const profiles = new Map();

  function limit(ip, identifier) {
    const key = `${ip ?? "?"}|${String(identifier ?? "").toLowerCase()}`;
    if (!allowByIp(ip ?? "?") || !allowByIdentity(key))
      throw new AccountError(
        "Muitas tentativas. Espere um minuto e tente de novo.",
        "limite",
      );
  }

  function validateUsername(raw) {
    const user = String(raw ?? "")
      .trim()
      .toLowerCase();
    if (!USERNAME_PATTERN.test(user))
      throw new AccountError(
        "Use um nome de 3 a 20 caracteres, com letras, números, ponto, hífen ou sublinhado.",
      );
    return user;
  }

  function validatePassword(raw) {
    const value = String(raw ?? "");
    if (value.length < config.minPassword)
      throw new AccountError(
        `A senha precisa de ${config.minPassword} caracteres ou mais.`,
      );
    if (value.length > MAX_PASSWORD)
      throw new AccountError("A senha é longa demais.");
    return value;
  }

  /**
   * How long will it take to change your username. Go to the profile to
   * the account screen doesn't need to guess the deadline — the server is the one who knows.
   */
  function usernameChange(account) {
    const nextAt = nextUsernameChange(account, {
      days: config.usernameChangeDays,
      now: now(),
    });
    return {
      dias: config.usernameChangeDays,
      proximaEm: nextAt,
      faltamDias: daysUntil(nextAt, now()),
    };
  }

  /**
   * Profile is what the client sees and what the server uses to authorize.
   */
  async function buildProfile(account) {
    if (!account) return null;
    const roles = (await repository.rolesOfAccount(account.id))
      .map(publicRole)
      .filter(Boolean)
      .sort((a, b) => b.posicao - a.posicao);
    const identities = await repository.identitiesOfAccount(account.id);
    const central = identities.find((identity) =>
      identity.provedor.startsWith("vertice:"),
    );
    const rawValues = roles.flatMap((role) => role.permissoes);
    const permissions = account.dono_em
      ? [...PERMISSION_KEYS]
      : expandPermissions(rawValues);
    return {
      id: account.id,
      usuario: account.usuario,
      // `usuario` is the login; `exibicao` is the name that others see.
      exibicao: displayNameOf(account),
      email: account.email ?? null,
      // Null = inherits the instance's default language.
      idioma: normalizeLanguage(account.idioma) ?? null,
      dono: Boolean(account.dono_em),
      convidado: false,
      // Google-only account does not have a password: the screen hides the field when changing the login.
      comSenha: Boolean(account.hash),
      cargos: roles,
      permissoes: permissions,
      troca: usernameChange(account),
      tv: Number(account.tv) || 0,
      avatar: account.avatar ?? null,
      avatarMime: account.avatar_mime ?? null,
      central: central
        ? {
            provider: central.provedor,
            subject: central.sujeito,
            displayName: central.nome ?? null,
            username: central.nome ?? null,
          }
        : null,
    };
  }

  function storeProfile(profile) {
    if (profile?.id) profiles.set(profile.id, profile);
    return profile;
  }

  function invalidateProfiles() {
    profiles.clear();
  }

  async function profileByAccountId(accountId) {
    if (!accountId) return null;
    if (profiles.has(accountId)) return profiles.get(accountId);
    const account = await repository.byId(accountId);
    if (!account) return null;
    return storeProfile(await buildProfile(account));
  }

  async function currentProfile(accountId) {
    const account = await repository.byId(accountId);
    if (!account) throw new AccountError("Conta não encontrada.", "credencial");
    return storeProfile(await buildProfile(account));
  }

  function mainRoleOf(accountId) {
    const profile = profiles.get(accountId);
    if (!profile) return null;
    if (profile.dono || profile.owner)
      return { nome: "Dono", cor: "#f0c674", dono: true };
    return profile.cargos[0]
      ? { nome: profile.cargos[0].nome, cor: profile.cargos[0].cor }
      : null;
  }

  /** All roles of an account, for the profile card (already public shape). */
  function rolesOf(accountId) {
    const profile = profiles.get(String(accountId ?? ""));
    return profile?.cargos ?? [];
  }

  async function canAccount(accountId, key) {
    const profile = await profileByAccountId(accountId);
    return Boolean(profile && (profile.owner || can(profile.permissoes, key)));
  }

  // ---- sessions -----------------------------------------------------------
  async function openSession(
    account,
    profile,
    { papel: roleName, ip, agente: agent },
  ) {
    const instant = now();
    const sid = randomUUID();
    const guest = roleName === "convidado";
    const expiresAt = guest
      ? instant + config.guestHours * 3_600_000
      : instant + config.refreshDays * 86_400_000;
    const refresh = guest ? null : randomBytes(32).toString("base64url");
    const tv = Number(account?.tv) || 0;

    await repository.insertSession({
      sid,
      conta_id: account?.id ?? null,
      papel: roleName,
      refresh_hash: refresh ? summary(refresh) : null,
      anterior_hash: null,
      geracao: 0,
      criada_em: instant,
      expira_em: expiresAt,
      revogada_em: null,
      tv,
      ip: ip ?? null,
      agente: agent ?? null,
    });

    const ttlMs = guest
      ? config.guestHours * 3_600_000
      : config.accessMinutes * 60_000;
    const access = await jwt.signAccess({
      accountId: account?.id ?? null,
      sid,
      role: roleName,
      username: profile.usuario,
      owner: profile.owner,
      tv,
      ttlMs,
    });

    return {
      sid,
      acesso: access,
      expiraEm: instant + ttlMs,
      refresh,
      refreshExpiraEm: expiresAt,
      perfil: profile,
    };
  }

  async function ensureOwner(account) {
    if (!account) return account;
    const owner = await repository.owner();
    if (owner) return account;
    if (config.initialOwner && config.initialOwner !== account.usuario)
      return account;
    const at = now();
    await repository.setOwner(account.id, at);
    // First two accounts registered at the same time: whoever is first on the
    // order of `dono_em` is the Owner; the other misses the mark.
    const chosen = await repository.owner();
    if (chosen?.id !== account.id) {
      await repository.setOwner(account.id, null);
      account.dono_em = null;
      return account;
    }
    account.dono_em = at;
    invalidateProfiles();
    events.info("conta", `owner set: ${account.usuario}`, {
      conta: account.id,
    });
    return account;
  }

  // ---- Prohibited -----------------------------------------------------------
  async function register({ usuario: rawUsername, senha: rawPassword, ip }) {
    limit(ip, rawUsername);
    const user = validateUsername(rawUsername);
    const cleanPassword = validatePassword(rawPassword);
    if (await repository.byUsername(user))
      throw new AccountError("Essa conta já existe nesta instância.");

    const { sal: salt, hash } = await password.createHash(cleanPassword);
    const account = {
      id: ids(),
      usuario: user,
      sal: salt,
      hash,
      email: null,
      criada_em: now(),
      dono_em: null,
      desativada_em: null,
      tv: 0,
    };
    await repository.insertAccount(account);
    await repository.linkRole(account.id, MEMBER_ROLE, now());
    await ensureOwner(account);
    const profile = storeProfile(await buildProfile(account));
    events.info("conta", `account created: ${user}`, { conta: account.id, ip });
    return openSession(account, profile, { papel: "conta", ip });
  }

  async function login({ usuario: rawUsername, senha: rawPassword, ip }) {
    const user = String(rawUsername ?? "")
      .trim()
      .toLowerCase();
    limit(ip, user);
    const account = await repository.byUsername(user);
    // Even without an account, the cost of scrypt is paid: time does not betray the name.
    if (!account?.hash || !account?.sal || account.desativada_em) {
      await password.spendVerificationTime();
      throw new AccountError("Nome ou senha incorretos.", "credencial");
    }
    if (!(await password.verifyHash(rawPassword, account.sal, account.hash))) {
      events.warning("conta", `login refused: ${user}`, { ip });
      throw new AccountError("Nome ou senha incorretos.", "credencial");
    }
    await ensureOwner(account);
    const profile = storeProfile(await buildProfile(account));
    events.info("conta", `login: ${user}`, { conta: account.id, ip });
    return openSession(account, profile, { papel: "conta", ip });
  }

  function createChallenge(ip, suggestedNonce, socketId) {
    // The challenge is only limited by IP: asking for a nonce is not a login attempt.
    if (!allowByIp(ip ?? "?"))
      throw new AccountError(
        "Muitas tentativas. Espere um minuto e tente de novo.",
        "limite",
      );
    const instant = now();
    if (challenges.size > MAX_CHALLENGES) {
      for (const [secretKey, payload] of challenges)
        if (payload.expira <= instant) challenges.delete(secretKey);
    }
    // The client can send the nonce they will use in GIS; so there is no
    // round trip request just to match it. Invalid format falls into
    // nonce drawn by the server.
    const suggested = String(suggestedNonce ?? "");
    const nonce = /^[A-Za-z0-9_-]{16,128}$/.test(suggested)
      ? suggested
      : randomBytes(18).toString("base64url");
    // It is stuck with the socket you requested: a nonce is no use for another client.
    challenges.set(nonce, {
      expira: instant + CHALLENGE_VALIDITY_MS,
      socketId: socketId ?? null,
    });
    return nonce;
  }

  function consumeChallenge(nonce, socketId) {
    const key = String(nonce ?? "");
    const data = challenges.get(key);
    challenges.delete(key);
    if (!data || data.expira <= now())
      throw new AccountError(
        "O login com Google expirou. Tente de novo.",
        "credencial",
      );
    if (data.socketId && socketId && data.socketId !== socketId)
      throw new AccountError(
        "O login com Google expirou. Tente de novo.",
        "credencial",
      );
  }

  function googleUsername(email, name) {
    const base = String(email?.split("@")[0] ?? name ?? "membro")
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, "")
      .slice(0, 20);
    return base.length >= 3 ? base : "membro";
  }

  async function loginWithGoogle({
    credencial: credential,
    desafio: challenge,
    ip,
    socketId,
  }) {
    if (!google)
      throw new AccountError(
        "O login com Google não está configurado neste servidor.",
        "credencial",
      );
    limit(ip, "google");
    consumeChallenge(challenge, socketId);
    let data;
    try {
      data = await google(credential, { expectedNonce: challenge });
    } catch (cause) {
      events.warning("conta", "Google refused", { ip, motivo: cause.message });
      throw new AccountError(
        "Não foi possível entrar com o Google. Tente de novo.",
        "credencial",
      );
    }

    const identity = await repository.identity("google", data.subject);
    let account = identity ? await repository.byId(identity.conta_id) : null;

    if (!account) {
      // No automatic email link: one password account with the same
      // Email is not hijacked by whoever controls the Google account.
      let user = googleUsername(data.email, data.name);
      let attempt = 2;
      while (await repository.byUsername(user)) {
        const suffix = `-${attempt++}`;
        user = `${user.slice(0, 20 - suffix.length)}${suffix}`;
      }
      account = {
        id: ids(),
        usuario: user,
        sal: null,
        hash: null,
        email: data.email,
        criada_em: now(),
        dono_em: null,
        desativada_em: null,
        tv: 0,
      };
      await repository.insertAccount(account);
      await repository.insertIdentity({
        provedor: "google",
        sujeito: data.subject,
        conta_id: account.id,
        email: data.email,
        nome: data.name,
        criada_em: now(),
      });
      await repository.linkRole(account.id, MEMBER_ROLE, now());
      events.info("conta", `Google account created: ${account.usuario}`, {
        conta: account.id,
        ip,
      });
    } else if (account.desativada_em) {
      throw new AccountError("Esta conta está desativada.", "credencial");
    }

    await ensureOwner(account);
    const profile = storeProfile(await buildProfile(account));
    return openSession(account, profile, { papel: "conta", ip });
  }

  // ---- renewal and resumption ------------------------------------------------
  /**
   * Reads a refresh token and returns its live session/account. With
   * `reuse: true` a token that was already rotated is treated as a copied
   * credential and the whole session is revoked. The read-only variant is used
   * by the official window to borrow the session already open in the app
   * without consuming its refresh token.
   */
  async function sessionForRefresh(refresh, { reuse = false, ip } = {}) {
    if (!refresh)
      throw new AccountError("Sessão expirada. Entre de novo.", "credencial");
    const hash = summary(refresh);
    const session = await repository.sessionByRefresh(hash);

    if (!session) {
      if (reuse) {
        // Refresh that has already been rotated returning: copied token signal.
        const used = await repository.sessionByPrevious(hash);
        if (used?.conta_id) {
          await repository.revokeSession(used.sid, now());
          const account = await repository.byId(used.conta_id);
          if (account) {
            await repository.setTokenVersion(account.id, Number(account.tv) + 1);
            invalidateProfiles();
          }
          events.warning("conta", "refresh reused; session revoked", {
            conta: used.conta_id,
            ip,
          });
          throw new AccountError("Sessão expirada. Entre de novo.", "reuso");
        }
      }
      throw new AccountError("Sessão expirada. Entre de novo.", "credencial");
    }

    if (
      session.revogada_em ||
      Number(session.expira_em) <= now() ||
      session.papel !== "conta" ||
      !session.conta_id
    )
      throw new AccountError("Sessão expirada. Entre de novo.", "credencial");

    const account = await repository.byId(session.conta_id);
    if (
      !account ||
      account.desativada_em ||
      Number(account.tv) !== Number(session.tv)
    ) {
      if (reuse) await repository.revokeSession(session.sid, now());
      throw new AccountError("Sessão encerrada. Entre de novo.", "credencial");
    }
    return { session, account };
  }

  async function issueAccess(session, account, profile) {
    const ttlMs = config.accessMinutes * 60_000;
    const access = await jwt.signAccess({
      accountId: account.id,
      sid: session.sid,
      role: "conta",
      username: profile.usuario,
      owner: profile.owner,
      tv: Number(account.tv),
      ttlMs,
    });
    return { access, expiresAt: now() + ttlMs };
  }

  async function renew({ refresh, ip }) {
    const { session, account } = await sessionForRefresh(refresh, {
      reuse: true,
      ip,
    });
    const newRefresh = randomBytes(32).toString("base64url");
    const expiresAt = now() + config.refreshDays * 86_400_000;
    await repository.rotateSession(session.sid, {
      refresh_hash: summary(newRefresh),
      anterior_hash: session.refresh_hash,
      geracao: Number(session.geracao) + 1,
      expira_em: expiresAt,
      tv: Number(account.tv),
      ip: ip ?? session.ip ?? null,
    });

    const profile = storeProfile(await buildProfile(account));
    const { access, expiresAt: accessExpiresAt } = await issueAccess(
      session,
      account,
      profile,
    );
    return {
      sid: session.sid,
      acesso: access,
      expiraEm: accessExpiresAt,
      refresh: newRefresh,
      refreshExpiraEm: expiresAt,
      perfil: profile,
    };
  }

  /**
   * Issues an access token for an existing refresh without rotating it. The
   * official link window uses this to recognize an account already signed in
   * on the same origin; the normal client keeps its refresh valid.
   */
  async function peek({ refresh }) {
    const { session, account } = await sessionForRefresh(refresh);
    const profile = storeProfile(await buildProfile(account));
    const { access, expiresAt } = await issueAccess(
      session,
      account,
      profile,
    );
    return {
      sid: session.sid,
      acesso: access,
      expiraEm: expiresAt,
      perfil: profile,
    };
  }

  async function authenticate({ token }) {
    const payload = await jwt.verifyAccess(token);
    const session = await repository.session(payload.sid);
    if (
      !session ||
      session.revogada_em ||
      Number(session.expira_em) <= now() ||
      session.papel !== payload.papel
    )
      throw new AccountError("Sessão expirada. Entre de novo.", "credencial");

    if (payload.papel === "convidado") {
      return {
        sid: session.sid,
        conta: null,
        perfil: {
          id: null,
          usuario: String(payload.usuario ?? "convidado"),
          email: null,
          idioma: null,
          dono: false,
          convidado: true,
          cargos: [],
          permissoes: [],
          tv: 0,
        },
      };
    }

    const account = await repository.byId(session.conta_id);
    if (
      !account ||
      account.desativada_em ||
      Number(account.tv) !== Number(payload.tv)
    )
      throw new AccountError("Sessão encerrada. Entre de novo.", "credencial");
    const profile = storeProfile(await buildProfile(account));
    return { sid: session.sid, conta: account, perfil: profile };
  }

  async function logout(sid) {
    if (sid) await repository.revokeSession(sid, now());
  }

  async function logoutEverywhere(accountId) {
    const account = await repository.byId(accountId);
    if (!account) return;
    await repository.setTokenVersion(account.id, Number(account.tv) + 1);
    await repository.revokeAccountSessions(account.id, now());
    invalidateProfiles();
  }

  async function loginAsGuest({ nome: rawName, ip }) {
    if (!config.guests)
      throw new AccountError(
        "Este servidor pede uma conta para entrar.",
        "credencial",
      );
    const name = String(rawName ?? "")
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .trim()
      .slice(0, 20);
    if (name.length < 2)
      throw new AccountError(
        "Informe um nome temporário com pelo menos 2 caracteres.",
      );
    limit(ip, `convidado:${name}`);
    if (await repository.byUsername(name.toLowerCase()))
      throw new AccountError(
        "Esse nome pertence a uma conta. Escolha outro.",
        "credencial",
      );
    // An account's nickname also reserves the name: `@nome` cannot point to
    // a guest who only stopped by.
    if (await repository.byDisplayName(displayNameKey(name)))
      throw new AccountError(
        "Esse nome é o de exibição de uma conta. Escolha outro.",
        "credencial",
      );
    const profile = {
      id: null,
      usuario: name,
      email: null,
      idioma: null,
      dono: false,
      convidado: true,
      cargos: [],
      permissoes: [],
      tv: 0,
    };
    return openSession(null, profile, { papel: "convidado", ip });
  }

  // ---- identity: nick and username change --------------------------------

  /**
   * Sets the display name. There is no deadline — the deadline is on login. It cannot
   * repeat another name (or another login): `@nome` in the chat must point to just one
   * person, and no one can impersonate a role.
   */
  async function setDisplayName(accountId, rawValue) {
    const account = await repository.byId(String(accountId ?? ""));
    if (!account) throw new AccountError("Conta não encontrada.", "credencial");
    const displayNameValue = cleanDisplayName(rawValue);
    if (!displayNameValue)
      throw new AccountError(
        "O nome de exibição vai de 2 a 20 caracteres: letras, números, espaço, ponto, hífen ou sublinhado.",
      );
    const key = displayNameKey(displayNameValue);
    if (key !== String(account.exibicao_chave ?? "")) {
      const busy = await repository.byDisplayName(key);
      if (busy && busy.id !== account.id)
        throw new AccountError(
          "Já existe alguém com esse nome de exibição.",
          "conflito",
        );
      const otherLogin = await repository.byUsername(key);
      if (otherLogin && otherLogin.id !== account.id)
        throw new AccountError(
          "Esse nome é o login de outra conta. Escolha outro.",
          "conflito",
        );
    }
    await repository.setDisplayName(account.id, displayNameValue, key);
    invalidateProfiles();
    events.info(
      "conta",
      `display name: ${account.usuario} → ${displayNameValue}`,
      {
        conta: account.id,
      },
    );
    return currentProfile(account.id);
  }

  /**
   * Change login within the deadline (`VERTICE_TROCAR_USUARIO_DIAS`). Ask for
   * the current password: a socket left open is not enough to take over
   * someone's account. Google-only accounts have no password to check, and a
   * centrally linked account authenticates through the provider — its local
   * password (if any) is not the identity on this server.
   */
  async function changeUsername(
    accountId,
    { usuario: rawUsername, senha: rawPassword, ip },
  ) {
    const account = await repository.byId(String(accountId ?? ""));
    if (!account) throw new AccountError("Conta não encontrada.", "credencial");
    limit(ip, account.usuario);

    const nextAt = nextUsernameChange(account, {
      days: config.usernameChangeDays,
      now: now(),
    });
    if (nextAt)
      throw new AccountError(
        `O nome de usuário muda a cada ${config.usernameChangeDays} dias. ` +
          `Faltam ${daysUntil(nextAt, now())} dia(s) — a próxima troca é em ` +
          `${new Date(nextAt).toLocaleDateString("pt-BR")}.`,
        "espera",
      );

    const user = validateUsername(rawUsername);
    if (user === account.usuario)
      throw new AccountError("Esse já é o seu nome de usuário.");

    if (account.hash && account.sal) {
      const centralLinked = (
        await repository.identitiesOfAccount(account.id)
      ).some((identity) => identity.provedor.startsWith("vertice:"));
      if (!centralLinked && !rawPassword)
        throw new AccountError(
          "Informe sua senha para trocar o nome de usuário.",
          "credencial",
        );
      if (
        !centralLinked &&
        !(await password.verifyHash(rawPassword, account.sal, account.hash))
      )
        throw new AccountError("Senha incorreta.", "credencial");
    }

    if (await repository.byUsername(user))
      throw new AccountError(
        "Essa conta já existe nesta instância.",
        "conflito",
      );
    const otherDisplayNameOf = await repository.byDisplayName(user);
    if (otherDisplayNameOf && otherDisplayNameOf.id !== account.id)
      throw new AccountError(
        "Alguém usa esse nome como exibição. Escolha outro.",
        "conflito",
      );

    const previous = account.usuario;
    await repository.setUsername(account.id, user, now());
    invalidateProfiles();
    events.info("conta", `login: ${previous} → ${user}`, {
      conta: account.id,
      ip,
    });
    return {
      usuarioAnterior: previous,
      perfil: await currentProfile(account.id),
    };
  }

  /**
   * Finds the local account for a central identity. The provider embeds the
   * official server id, which changes when that installation is rebuilt; the
   * subject (official account id) does not. If the exact pair is gone, accept
   * another Vértice provider with the same subject. Rows whose account was
   * deleted are removed so they cannot keep blocking a new link.
   */
  async function centralIdentity(provider, subject) {
    const cleanProvider = String(provider ?? "").trim().slice(0, 120);
    const cleanSubject = String(subject ?? "").trim().slice(0, 200);
    if (!cleanProvider || !cleanSubject) return null;
    const exact = await repository.identity(cleanProvider, cleanSubject);
    if (exact) {
      const account = await repository.byId(exact.conta_id);
      if (account) return { identity: exact, account };
      await repository.deleteIdentity(exact.conta_id, exact.provedor);
    }
    if (!cleanProvider.startsWith("vertice:")) return null;
    const candidates = await repository.identitiesBySubject(cleanSubject);
    for (const identity of candidates) {
      if (!identity.provedor.startsWith("vertice:")) continue;
      const account = await repository.byId(identity.conta_id);
      if (!account) {
        await repository.deleteIdentity(identity.conta_id, identity.provedor);
        continue;
      }
      return { identity, account };
    }
    return null;
  }

  /** Keeps the stored provider in sync with the official server we just saw. */
  async function adoptCentralProvider(found, provider, subject) {
    if (!found || found.identity.provedor === provider) return;
    await repository.deleteIdentityPair(found.identity.provedor, subject);
    await repository.insertIdentity({
      provedor: provider,
      sujeito: subject,
      conta_id: found.account.id,
      email: found.identity.email ?? null,
      nome: found.identity.nome ?? null,
      criada_em: found.identity.criada_em ?? now(),
    });
    invalidateProfiles();
  }

  /**
   * Links an external identity (currently the official central account) to a
   * local account. The pair provider+subject is unique: a central identity can
   * point to only one local account, and a local account can have only one
   * official link.
   */
  async function linkIdentity(
    accountId,
    { provider, subject, email = null, nome = null },
  ) {
    const account = await repository.byId(String(accountId ?? ""));
    if (!account) throw new AccountError("Conta não encontrada.", "credencial");
    const cleanProvider = String(provider ?? "").trim().slice(0, 120);
    const cleanSubject = String(subject ?? "").trim().slice(0, 200);
    if (!cleanProvider || !cleanSubject)
      throw new AccountError("Vínculo inválido.", "validacao");
    const found = await centralIdentity(cleanProvider, cleanSubject);
    if (found) {
      if (found.account.id !== account.id)
        throw new AccountError(
          "Esta conta oficial já está vinculada a outro usuário neste servidor.",
          "conflito",
        );
      await adoptCentralProvider(found, cleanProvider, cleanSubject);
      return currentProfile(account.id);
    }
    const own = await repository.identitiesOfAccount(account.id);
    const sameProvider = (identity) =>
      identity.provedor === cleanProvider ||
      (cleanProvider.startsWith("vertice:") &&
        identity.provedor.startsWith("vertice:"));
    if (
      own.some(
        (identity) =>
          identity.sujeito !== cleanSubject && sameProvider(identity),
      )
    )
      throw new AccountError(
        "Este usuário já está vinculado a outra conta oficial.",
        "conflito",
      );
    await repository.insertIdentity({
      provedor: cleanProvider,
      sujeito: cleanSubject,
      conta_id: account.id,
      email: email ? String(email).slice(0, 320) : null,
      nome: nome ? String(nome).slice(0, 80) : null,
      criada_em: now(),
    });
    invalidateProfiles();
    return currentProfile(account.id);
  }

  async function identitiesOf(accountId) {
    return repository.identitiesOfAccount(accountId);
  }

  /**
   * Finds the local account linked to a central identity, if any. Used by the
   * "Logar com Vértice" flow to decide whether it can assume an existing
   * account or needs a new local @.
   */
  async function centralLink(provider, subject) {
    const cleanProvider = String(provider ?? "").trim().slice(0, 120);
    const cleanSubject = String(subject ?? "").trim().slice(0, 200);
    if (!cleanProvider || !cleanSubject) return null;
    const found = await centralIdentity(cleanProvider, cleanSubject);
    if (!found) return null;
    const profile = await profileByAccountId(found.account.id);
    if (!profile) return null;
    return {
      accountId: found.account.id,
      handle: profile.usuario,
      displayName: profile.exibicao,
      profile,
    };
  }

  /**
   * Creates or assumes the local account for a central identity. This is the
   * login path: an existing link is reused as-is; a new one gets the @ chosen
   * by the person. The central account never supplies the local password.
   */
  async function assumeCentralAccount({
    provider,
    subject,
    handle,
    username,
    displayName,
    avatar = null,
    ip,
  }) {
    const cleanProvider = String(provider ?? "").trim().slice(0, 120);
    const cleanSubject = String(subject ?? "").trim().slice(0, 200);
    if (!cleanProvider || !cleanSubject)
      throw new AccountError("Vínculo inválido.", "validacao");
    const found = await centralIdentity(cleanProvider, cleanSubject);
    let account = found?.account ?? null;
    if (account?.desativada_em)
      throw new AccountError("Esta conta está desativada.", "credencial");

    if (!account) {
      const localHandle = validateUsername(handle || username || displayName || "");
      if (await repository.byUsername(localHandle))
        throw new AccountError(
          "Esse @ já está em uso neste servidor. Escolha outro.",
          "conflito",
        );
      let nickname = cleanDisplayName(displayName || localHandle);
      if (!nickname) nickname = localHandle;
      let nicknameKey = displayNameKey(nickname);
      if (await repository.byDisplayName(nicknameKey)) {
        nickname = cleanDisplayName(localHandle) || localHandle;
        nicknameKey = displayNameKey(nickname);
        if (await repository.byDisplayName(nicknameKey))
          throw new AccountError(
            "Esse nome já está em uso neste servidor. Escolha outro @.",
            "conflito",
          );
      }
      account = {
        id: ids(),
        usuario: localHandle,
        sal: null,
        hash: null,
        email: null,
        criada_em: now(),
        dono_em: null,
        desativada_em: null,
        tv: 0,
        exibicao: nickname,
        exibicao_chave: nicknameKey,
        usuario_trocado_em: null,
        idioma: null,
        avatar: avatar ? String(avatar).slice(0, 500) : null,
        avatar_mime: null,
      };
      await repository.insertAccount(account);
      await repository.linkRole(account.id, MEMBER_ROLE, now());
      await ensureOwner(account);
      await repository.insertIdentity({
        provedor: cleanProvider,
        sujeito: cleanSubject,
        conta_id: account.id,
        email: null,
        nome: nickname,
        criada_em: now(),
      });
      invalidateProfiles();
    } else {
      await adoptCentralProvider(found, cleanProvider, cleanSubject);
    }

    const profile = storeProfile(await buildProfile(account));
    return openSession(account, profile, { papel: "conta", ip });
  }

  async function unlinkCentral(accountId) {
    const own = await repository.identitiesOfAccount(accountId);
    for (const identity of own) {
      if (identity.provedor.startsWith("vertice:"))
        await repository.deleteIdentity(accountId, identity.provedor);
    }
    invalidateProfiles();
    return currentProfile(accountId);
  }

  /**
   * Records the language chosen by the person. The interface has already changed locally;
   * This call only ensures that the choice accompanies the account on another device.
   */
  async function setAvatar(accountId, { avatar, mime }) {
    const account = await repository.byId(String(accountId ?? ""));
    if (!account) throw new AccountError("Conta não encontrada.", "credencial");
    await repository.setAvatar(account.id, avatar, mime);
    invalidateProfiles();
    return currentProfile(account.id);
  }

  async function setLanguage(accountId, value) {
    const account = await repository.byId(String(accountId ?? ""));
    if (!account) throw new AccountError("Conta não encontrada.", "credencial");
    const language = normalizeLanguage(value);
    if (!language)
      throw new AccountError("Idioma inválido. Use pt, en ou es.", "validacao");
    await repository.setLanguage(account.id, language);
    invalidateProfiles();
    return currentProfile(account.id);
  }

  // ---- roles ------------------------------------------------------------
  function require(profile, key) {
    if (!profile || !(profile.owner || can(profile.permissoes, key)))
      throw new AccountError("Você não tem permissão para isso.", "permissao");
  }

  function validatePermissions(profile, list) {
    if (!Array.isArray(list))
      throw new AccountError("Lista de permissões inválida.");
    const cleanValues = [...new Set(list.map(String))];
    for (const key of cleanValues) {
      if (!PERMISSION_KEYS.includes(key))
        throw new AccountError(`Permissão desconhecida: ${key}.`);
      if (!profile.owner && !can(profile.permissoes, key))
        throw new AccountError(
          "Você não pode conceder uma permissão que não tem.",
          "permissao",
        );
    }
    return cleanValues;
  }

  function canManageRole(profile, role) {
    if (!profile || !role) return false;
    if (profile.owner) return true;
    return profilePosition(profile) > Number(role.posicao);
  }

  async function listRoles() {
    return (await repository.listRoles()).map(publicRole);
  }

  async function createRole(
    profile,
    { nome: displayName, cor: color, permissoes: permissionSet },
  ) {
    require(profile, "gerenciar_cargos");
    const cleanName = cleanRoleName(displayName);
    if (!cleanName) throw new AccountError("Dê um nome ao cargo.");
    const cleanColor = validColor(color) ? color.toLowerCase() : "#c7f277";
    const permissionList = validatePermissions(profile, permissionSet ?? []);
    const existing = await repository.listRoles();
    if (existing.length >= 50)
      throw new AccountError("Este servidor já tem cargos demais.");
    const below = existing
      .filter((role) => Number(role.posicao) < profilePosition(profile))
      .sort((a, b) => Number(b.posicao) - Number(a.posicao));
    const reference = below[0]
      ? Number(below[0].posicao)
      : profilePosition(profile);
    const position = Math.max(1, reference - 1);
    const role = {
      id: ids(),
      nome: cleanName,
      cor: cleanColor,
      posicao: position,
      permissoes: JSON.stringify(permissionList),
      sistema: 0,
      criada_em: now(),
    };
    await repository.insertRole(role);
    invalidateProfiles();
    return publicRole(role);
  }

  async function editRole(
    profile,
    { id, nome: displayName, cor: color, permissoes: permissionSet },
  ) {
    require(profile, "gerenciar_cargos");
    const role = await repository.role(String(id ?? ""));
    if (!role) throw new AccountError("Cargo não encontrado.");
    if (!canManageRole(profile, role))
      throw new AccountError(
        "Você só pode editar cargos abaixo do seu.",
        "hierarquia",
      );
    const values = {};
    if (displayName !== undefined) {
      const clean = cleanRoleName(displayName);
      if (!clean) throw new AccountError("Dê um nome ao cargo.");
      values.nome = clean;
    }
    if (color !== undefined) {
      if (!validColor(color)) throw new AccountError("Cor inválida.");
      values.cor = color.toLowerCase();
    }
    if (permissionSet !== undefined)
      values.permissoes = JSON.stringify(
        validatePermissions(profile, permissionSet),
      );
    if (Object.keys(values).length === 0) return publicRole(role);
    await repository.updateRole(role.id, values);
    invalidateProfiles();
    const updated = await repository.role(role.id);
    return publicRole(updated);
  }

  async function removeRole(profile, id) {
    require(profile, "gerenciar_cargos");
    const role = await repository.role(String(id ?? ""));
    if (!role) throw new AccountError("Cargo não encontrado.");
    if (role.sistema)
      throw new AccountError(
        "Os cargos iniciais não podem ser apagados; edite-os.",
      );
    if (!canManageRole(profile, role))
      throw new AccountError(
        "Você só pode apagar cargos abaixo do seu.",
        "hierarquia",
      );
    const affected = (await repository.accountsWithRole(role.id)).map(
      (row) => row.conta_id,
    );
    await repository.removeLinksForRole(role.id);
    await repository.deleteRole(role.id);
    invalidateProfiles();
    return { id: role.id, afetados: affected };
  }

  async function reorderRoles(profile, ids) {
    require(profile, "gerenciar_cargos");
    if (!Array.isArray(ids) || ids.length === 0)
      throw new AccountError("Ordem inválida.");
    const list = [...new Set(ids.map(String))];
    const roles = await repository.listRoles();
    const byId = new Map(roles.map((role) => [role.id, role]));
    for (const id of list) {
      const role = byId.get(id);
      if (!role) throw new AccountError("Cargo não encontrado.");
      if (!canManageRole(profile, role))
        throw new AccountError(
          "Você só pode reordenar cargos abaixo do seu.",
          "hierarquia",
        );
    }
    const base = profile.owner
      ? 900
      : Math.max(1, profilePosition(profile) - 1);
    const positions = list.map((id, index) => ({
      id,
      posicao: base - index * 10,
    }));
    if (positions.some((item) => item.posicao <= 0))
      throw new AccountError("Cargos demais para reordenar.");
    await repository.reorderRoles(positions);
    invalidateProfiles();
    return listRoles();
  }

  // ---- members -----------------------------------------------------------
  function publicMember(account, roleList = []) {
    return {
      contaId: account.id,
      usuario: account.usuario,
      exibicao: displayNameOf(account),
      avatar: account.avatar ?? null,
      avatarMime: account.avatar_mime ?? null,
      email: account.email ?? null,
      dono: Boolean(account.dono_em),
      cargos: roleList
        .map(publicRole)
        .filter(Boolean)
        .sort((a, b) => b.posicao - a.posicao),
    };
  }

  async function memberOf(accountId) {
    const account = await repository.byId(accountId);
    if (!account) return null;
    const roles = await repository.rolesOfAccount(account.id);
    return publicMember(account, roles);
  }

  async function listMembers(profile) {
    if (
      !profile ||
      (!profile.owner &&
        !can(profile.permissoes, "gerenciar_cargos") &&
        !can(profile.permissoes, "gerenciar_membros"))
    )
      throw new AccountError("Você não tem permissão para isso.", "permissao");

    const [accountRecords, links, roleList] = await Promise.all([
      repository.listAccounts(),
      repository.links(),
      repository.listRoles(),
    ]);
    const roleById = new Map(roleList.map((role) => [role.id, role]));
    const byAccount = new Map();
    for (const link of links) {
      const role = roleById.get(link.cargo_id);
      if (!role) continue;
      const list = byAccount.get(link.conta_id) ?? [];
      list.push(role);
      byAccount.set(link.conta_id, list);
    }
    const members = accountRecords.map((account) =>
      publicMember(account, byAccount.get(account.id) ?? []),
    );
    const memberPosition = (member) =>
      member.owner
        ? Infinity
        : Math.max(0, ...member.cargos.map((role) => role.posicao));
    return members.sort(
      (a, b) =>
        memberPosition(b) - memberPosition(a) ||
        a.usuario.localeCompare(b.usuario, "pt-BR"),
    );
  }

  /**
   * Lean list for room permissions screen: who's who, no email and
   * no roles. Member name already appears in the room list, so this does not
   * exposes nothing new — and is only delivered to those who manage the room.
   */
  /**
   * Profile all accounts at once, with the main role already resolved.
   * That's what the list of those who watch a channel needs: the same rule of
   * `buildProfile`, without email and without a query per account.
   */
  async function profilesByAccount() {
    const [accountRecords, roleList, links] = await Promise.all([
      repository.listAccounts(),
      repository.listRoles(),
      repository.links(),
    ]);
    const roleById = new Map(roleList.map((role) => [role.id, role]));
    const byAccount = new Map();
    for (const link of links) {
      const role = publicRole(roleById.get(link.cargo_id));
      if (!role) continue;
      byAccount.set(link.conta_id, [
        ...(byAccount.get(link.conta_id) ?? []),
        role,
      ]);
    }
    return accountRecords
      .map((account) => {
        const mine = (byAccount.get(account.id) ?? []).sort(
          (a, b) => Number(b.posicao) - Number(a.posicao),
        );
        const owner = Boolean(account.dono_em);
        const profile = {
          id: account.id,
          usuario: account.usuario,
          exibicao: displayNameOf(account),
          email: null,
          dono: owner,
          convidado: false,
          cargos: mine,
          permissoes: owner
            ? [...PERMISSION_KEYS]
            : expandPermissions(mine.flatMap((role) => role.permissoes)),
          tv: Number(account.tv) || 0,
        };
        storeProfile(profile);
        return {
          contaId: account.id,
          usuario: account.usuario,
          exibicao: profile.exibicao,
          dono: owner,
          cargo: mainRole(profile),
          perfil: profile,
        };
      })
      .sort((a, b) => a.usuario.localeCompare(b.usuario, "pt-BR"));
  }

  async function publicMembers() {
    const accounts = await repository.listAccounts();
    return accounts
      .map((account) => ({
        contaId: account.id,
        usuario: account.usuario,
        exibicao: displayNameOf(account),
        dono: Boolean(account.dono_em),
      }))
      .sort((a, b) => a.usuario.localeCompare(b.usuario, "pt-BR"));
  }

  // ---- admin panel ---------------------------------------------

  /** Public shape for the admin panel: never includes salt/hash. */
  function adminShape(account, roles = []) {
    const owner = Boolean(account.dono_em);
    return {
      id: account.id,
      usuario: account.usuario,
      exibicao: displayNameOf(account),
      email: account.email ?? null,
      dono: owner,
      cargo: owner
        ? { nome: "Dono", cor: "#f0c674", dono: true }
        : roles[0]
          ? { nome: roles[0].nome, cor: roles[0].cor }
          : null,
      comSenha: Boolean(account.hash),
      idioma: normalizeLanguage(account.idioma) ?? null,
      criadaEm: Number(account.criada_em) || null,
      desativadaEm: Number(account.desativada_em) || null,
      tv: Number(account.tv) || 0,
    };
  }

  async function adminAccount(accountId) {
    const account = await repository.byId(String(accountId ?? ""));
    if (!account) throw new AccountError("Conta não encontrada.", "credencial");
    const roles = await repository.rolesOfAccount(account.id);
    return adminShape(account, roles);
  }

  async function listAccountsForAdmin() {
    const [accountList, roleList, links] = await Promise.all([
      repository.listAccounts(),
      repository.listRoles(),
      repository.links(),
    ]);
    const roleById = new Map(roleList.map((role) => [role.id, role]));
    const byAccount = new Map();
    for (const link of links) {
      const role = publicRole(roleById.get(link.cargo_id));
      if (!role) continue;
      const mine = byAccount.get(link.conta_id) ?? [];
      mine.push(role);
      byAccount.set(link.conta_id, mine);
    }
    return accountList
      .map((account) => {
        const roles = (byAccount.get(account.id) ?? []).sort(
          (a, b) => Number(b.posicao) - Number(a.posicao),
        );
        return adminShape(account, roles);
      })
      .sort((a, b) => a.usuario.localeCompare(b.usuario, "pt-BR"));
  }

  /**
   * Admin override for a login. The person's own screen enforces the 30-day
   * deadline and asks for the current password; the owner's panel deliberately
   * does not — it is a correction tool.
   */
  async function adminChangeUsername(accountId, rawUsername) {
    const account = await repository.byId(String(accountId ?? ""));
    if (!account) throw new AccountError("Conta não encontrada.", "credencial");
    const user = validateUsername(rawUsername);
    if (user === account.usuario) return currentProfile(account.id);
    if (await repository.byUsername(user))
      throw new AccountError("Essa conta já existe nesta instância.", "conflito");
    const otherDisplayName = await repository.byDisplayName(user);
    if (otherDisplayName && otherDisplayName.id !== account.id)
      throw new AccountError(
        "Alguém usa esse nome como exibição. Escolha outro.",
        "conflito",
      );
    const previous = account.usuario;
    await repository.setUsername(account.id, user, now());
    invalidateProfiles();
    events.info("conta", `admin login: ${previous} → ${user}`, {
      conta: account.id,
    });
    return currentProfile(account.id);
  }

  /**
   * Admin password reset. Hashes the new value and invalidates every existing
   * token/session (the caller also closes live sockets).
   */
  async function adminResetPassword(accountId, rawPassword) {
    const account = await repository.byId(String(accountId ?? ""));
    if (!account) throw new AccountError("Conta não encontrada.", "credencial");
    const value = validatePassword(rawPassword);
    const { sal, hash } = await password.createHash(value);
    await repository.setPassword(account.id, sal, hash);
    await logoutEverywhere(account.id);
    events.info("conta", `admin password reset: ${account.usuario}`, {
      conta: account.id,
    });
    return adminAccount(account.id);
  }

  async function assignRole(profile, accountId, roleId) {
    require(profile, "gerenciar_membros");
    const account = await repository.byId(String(accountId ?? ""));
    if (!account) throw new AccountError("Membro não encontrado.");
    if (account.dono_em)
      throw new AccountError("O Dono não recebe cargos.", "hierarquia");
    const role = await repository.role(String(roleId ?? ""));
    if (!role) throw new AccountError("Cargo não encontrado.");
    if (!canManageRole(profile, role))
      throw new AccountError(
        "Você só pode dar cargos abaixo do seu.",
        "hierarquia",
      );
    const targetRoles = await repository.rolesOfAccount(account.id);
    const targetPosition = Math.max(
      0,
      ...targetRoles.map((targetRole) => Number(targetRole.posicao)),
    );
    if (!profile.owner && targetPosition >= profilePosition(profile))
      throw new AccountError(
        "Você não pode gerenciar alguém no seu nível ou acima.",
        "hierarquia",
      );
    await repository.linkRole(account.id, role.id, now());
    invalidateProfiles();
    return memberOf(account.id);
  }

  async function removeRoleFrom(profile, accountId, roleId) {
    require(profile, "gerenciar_membros");
    const account = await repository.byId(String(accountId ?? ""));
    if (!account) throw new AccountError("Membro não encontrado.");
    if (account.dono_em)
      throw new AccountError("O Dono não perde cargos.", "hierarquia");
    const role = await repository.role(String(roleId ?? ""));
    if (!role) throw new AccountError("Cargo não encontrado.");
    if (!canManageRole(profile, role))
      throw new AccountError(
        "Você só pode tirar cargos abaixo do seu.",
        "hierarquia",
      );
    const targetRoles = await repository.rolesOfAccount(account.id);
    const targetPosition = Math.max(
      0,
      ...targetRoles.map((targetRole) => Number(targetRole.posicao)),
    );
    if (!profile.owner && targetPosition >= profilePosition(profile))
      throw new AccountError(
        "Você não pode gerenciar alguém no seu nível ou acima.",
        "hierarquia",
      );
    await repository.unlink(account.id, role.id);
    invalidateProfiles();
    return memberOf(account.id);
  }

  return {
    register: register,
    login: login,
    loginWithGoogle: loginWithGoogle,
    loginAsGuest: loginAsGuest,
    createChallenge: createChallenge,
    renew: renew,
    peek: peek,
    authenticate: authenticate,
    logout: logout,
    logoutEverywhere: logoutEverywhere,
    setDisplayName: setDisplayName,
    changeUsername: changeUsername,
    setLanguage: setLanguage,
    setAvatar: setAvatar,
    linkIdentity,
    identitiesOf,
    centralLink,
    assumeCentralAccount,
    unlinkCentral,
    currentProfile: currentProfile,
    profileByAccountId: profileByAccountId,
    adminAccount: adminAccount,
    listAccountsForAdmin: listAccountsForAdmin,
    adminChangeUsername: adminChangeUsername,
    adminResetPassword: adminResetPassword,
    canAccount: canAccount,
    mainRoleOf: mainRoleOf,
    rolesOf: rolesOf,
    invalidateProfiles: invalidateProfiles,
    listRoles: listRoles,
    createRole: createRole,
    editRole: editRole,
    removeRole: removeRole,
    reorderRoles: reorderRoles,
    listMembers: listMembers,
    publicMembers: publicMembers,
    profilesByAccount: profilesByAccount,
    assignRole: assignRole,
    removeRoleFrom: removeRoleFrom,
    memberOf: memberOf,
    cleanExpiredSessions: () => repository.deleteExpiredSessions(now()),
  };
}
