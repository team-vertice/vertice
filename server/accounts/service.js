// Account, session, guest and roles rules. Does not know WebSocket or HTTP:
// receives repository, JWT, password hash, and a clock. The transport adapter
// (index.js) is what converts this into messages.
import { randomBytes, randomUUID, createHash } from "node:crypto";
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

const USUARIO = /^[a-z0-9_.-]{3,20}$/;
const VALIDADE_DO_DESAFIO_MS = 5 * 60 * 1000;
const MAXIMO_DE_DESAFIOS = 10_000;
const SENHA_MAXIMA = 200;

export class AccountError extends Error {
  constructor(message, code = "validacao") {
    super(message);
    this.name = "AccountError";
    this.codigo = code;
  }
}

const resumo = (text) =>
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
  events = { info() {}, warning() {}, error() {} },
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

  function validarUsuario(raw) {
    const user = String(raw ?? "").trim().toLowerCase();
    if (!USUARIO.test(user))
      throw new AccountError(
        "Use um nome de 3 a 20 caracteres, com letras, números, ponto, hífen ou sublinhado.",
      );
    return user;
  }

  function validarSenha(raw) {
    const value = String(raw ?? "");
    if (value.length < config.senhaMinima)
      throw new AccountError(
        `A senha precisa de ${config.senhaMinima} caracteres ou mais.`,
      );
    if (value.length > SENHA_MAXIMA)
      throw new AccountError("A senha é longa demais.");
    return value;
  }

  /**
 * How long will it take to change your username. Go to the profile to
 * the account screen doesn't need to guess the deadline — the server is the one who knows.
 */
  function usernameChange(account) {
    const nextAt = nextUsernameChange(account, {
      days: config.trocaDeUsuarioDias,
      now: now(),
    });
    return {
      dias: config.trocaDeUsuarioDias,
      proximaEm: nextAt,
      faltamDias: daysUntil(nextAt, now()),
    };
  }

  /**
 * Profile is what the client sees and what the server uses to authorize.
 */
  async function buildProfile(account) {
    if (!account) return null;
    const roles = (await repository.cargosDaConta(account.id))
      .map(publicRole)
      .filter(Boolean)
      .sort((a, b) => b.posicao - a.posicao);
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
    };
  }

  function storeProfile(profile) {
    if (profile?.id) profiles.set(profile.id, profile);
    return profile;
  }

  function invalidateProfiles() {
    profiles.clear();
  }

  async function profileByAccountId(contaId) {
    if (!contaId) return null;
    if (profiles.has(contaId)) return profiles.get(contaId);
    const account = await repository.porId(contaId);
    if (!account) return null;
    return storeProfile(await buildProfile(account));
  }

  async function currentProfile(contaId) {
    const account = await repository.porId(contaId);
    if (!account) throw new AccountError("Conta não encontrada.", "credencial");
    return storeProfile(await buildProfile(account));
  }

  function mainRoleOf(contaId) {
    const profile = profiles.get(contaId);
    if (!profile) return null;
    if (profile.dono)
      return { nome: "Dono", cor: "#f0c674", dono: true };
    return profile.cargos[0]
      ? { nome: profile.cargos[0].nome, cor: profile.cargos[0].cor }
      : null;
  }

  async function canAccount(contaId, key) {
    const profile = await profileByAccountId(contaId);
    return Boolean(profile && (profile.dono || can(profile.permissoes, key)));
  }

  // ---- sessions -----------------------------------------------------------
  async function openSession(account, profile, { papel: roleName, ip, agente }) {
    const instant = now();
    const sid = randomUUID();
    const guest = roleName === "convidado";
    const expiresAt = guest
      ? instant + config.horasDeConvidado * 3_600_000
      : instant + config.diasDeRefresh * 86_400_000;
    const refresh = guest ? null : randomBytes(32).toString("base64url");
    const tv = Number(account?.tv) || 0;

    await repository.inserirSessao({
      sid,
      conta_id: account?.id ?? null,
      papel: roleName,
      refresh_hash: refresh ? resumo(refresh) : null,
      anterior_hash: null,
      geracao: 0,
      criada_em: instant,
      expira_em: expiresAt,
      revogada_em: null,
      tv,
      ip: ip ?? null,
      agente: agente ?? null,
    });

    const ttlMs = guest
      ? config.horasDeConvidado * 3_600_000
      : config.minutosDeAcesso * 60_000;
    const access = await jwt.signAccess({
      accountId: account?.id ?? null,
      sid,
      role: roleName,
      username: profile.usuario,
      owner: profile.dono,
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
    const owner = await repository.dono();
    if (owner) return account;
    if (config.donoInicial && config.donoInicial !== account.usuario) return account;
    const em = now();
    await repository.definirDono(account.id, em);
    // First two accounts registered at the same time: whoever is first on the
    // order of `dono_em` is the Owner; the other misses the mark.
    const escolhido = await repository.dono();
    if (escolhido?.id !== account.id) {
      await repository.definirDono(account.id, null);
      account.dono_em = null;
      return account;
    }
    account.dono_em = em;
    invalidateProfiles();
    events.info("conta", `dono definido: ${account.usuario}`, {
      conta: account.id,
    });
    return account;
  }

  // ---- Prohibited -----------------------------------------------------------
  async function register({ usuario: rawUsername, senha: rawPassword, ip }) {
    limit(ip, rawUsername);
    const user = validarUsuario(rawUsername);
    const cleanPassword = validarSenha(rawPassword);
    if (await repository.porUsuario(user))
      throw new AccountError("Essa conta já existe nesta instância.");

    const { sal, hash } = await password.createHash(cleanPassword);
    const account = {
      id: ids(),
      usuario: user,
      sal,
      hash,
      email: null,
      criada_em: now(),
      dono_em: null,
      desativada_em: null,
      tv: 0,
    };
    await repository.inserirConta(account);
    await repository.vincular(account.id, MEMBER_ROLE, now());
    await ensureOwner(account);
    const profile = storeProfile(await buildProfile(account));
    events.info("conta", `conta criada: ${user}`, { conta: account.id, ip });
    return openSession(account, profile, { papel: "conta", ip });
  }

  async function login({ usuario: rawUsername, senha: rawPassword, ip }) {
    const user = String(rawUsername ?? "").trim().toLowerCase();
    limit(ip, user);
    const account = await repository.porUsuario(user);
    // Even without an account, the cost of scrypt is paid: time does not betray the name.
    if (!account?.hash || !account?.sal || account.desativada_em) {
      await password.spendVerificationTime();
      throw new AccountError("Nome ou senha incorretos.", "credencial");
    }
    if (!(await password.verifyHash(rawPassword, account.sal, account.hash))) {
      events.warning("conta", `login recusado: ${user}`, { ip });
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
    if (challenges.size > MAXIMO_DE_DESAFIOS) {
      for (const [secretKey, payload] of challenges)
        if (payload.expira <= instant) challenges.delete(secretKey);
    }
    // The client can send the nonce they will use in GIS; so there is no
    // round trip request just to match it. Invalid format falls into
    // nonce drawn by the server.
    const sugerido = String(suggestedNonce ?? "");
    const nonce = /^[A-Za-z0-9_-]{16,128}$/.test(sugerido)
      ? sugerido
      : randomBytes(18).toString("base64url");
    // It is stuck with the socket you requested: a nonce is no use for another client.
    challenges.set(nonce, {
      expira: instant + VALIDADE_DO_DESAFIO_MS,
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

  async function loginWithGoogle({ credencial: credential, desafio: challenge, ip, socketId }) {
    if (!google)
      throw new AccountError(
        "O login com Google não está configurado neste servidor.",
        "credencial",
      );
    limit(ip, "google");
    consumeChallenge(challenge, socketId);
    let data;
    try {
      data = await google(credential, { nonceEsperado: challenge });
    } catch (cause) {
      events.warning("conta", "Google recusado", { ip, motivo: cause.message });
      throw new AccountError(
        "Não foi possível entrar com o Google. Tente de novo.",
        "credencial",
      );
    }

    const identity = await repository.identidade("google", data.sujeito);
    let account = identity
      ? await repository.porId(identity.conta_id)
      : null;

    if (!account) {
      // No automatic email link: one password account with the same
      // Email is not hijacked by whoever controls the Google account.
      let user = googleUsername(data.email, data.nome);
      let attempt = 2;
      while (await repository.porUsuario(user)) {
        const sufixo = `-${attempt++}`;
        user = `${user.slice(0, 20 - sufixo.length)}${sufixo}`;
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
      await repository.inserirConta(account);
      await repository.inserirIdentidade({
        provedor: "google",
        sujeito: data.sujeito,
        conta_id: account.id,
        email: data.email,
        nome: data.nome,
        criada_em: now(),
      });
      await repository.vincular(account.id, MEMBER_ROLE, now());
      events.info("conta", `conta Google criada: ${account.usuario}`, {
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
  async function renew({ refresh, ip }) {
    if (!refresh)
      throw new AccountError("Sessão expirada. Entre de novo.", "credencial");
    const hash = resumo(refresh);
    const session = await repository.sessaoPorRefresh(hash);

    if (!session) {
      // Refresh that has already been rotated returning: copied token signal.
      const usada = await repository.sessaoPorAnterior(hash);
      if (usada?.conta_id) {
        await repository.revogarSessao(usada.sid, now());
        const account = await repository.porId(usada.conta_id);
        if (account) {
          await repository.definirTv(account.id, Number(account.tv) + 1);
          invalidateProfiles();
        }
        events.warning("conta", "refresh reutilizado; sessão revogada", {
          conta: usada.conta_id,
          ip,
        });
        throw new AccountError(
          "Sessão expirada. Entre de novo.",
          "reuso",
        );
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

    const account = await repository.porId(session.conta_id);
    if (
      !account ||
      account.desativada_em ||
      Number(account.tv) !== Number(session.tv)
    ) {
      await repository.revogarSessao(session.sid, now());
      throw new AccountError("Sessão encerrada. Entre de novo.", "credencial");
    }

    const novoRefresh = randomBytes(32).toString("base64url");
    const expiresAt = now() + config.diasDeRefresh * 86_400_000;
    await repository.rotacionarSessao(session.sid, {
      refresh_hash: resumo(novoRefresh),
      anterior_hash: session.refresh_hash,
      geracao: Number(session.geracao) + 1,
      expira_em: expiresAt,
      tv: Number(account.tv),
      ip: ip ?? session.ip ?? null,
    });

    const profile = storeProfile(await buildProfile(account));
    const ttlMs = config.minutosDeAcesso * 60_000;
    const access = await jwt.signAccess({
      accountId: account.id,
      sid: session.sid,
      role: "conta",
      username: profile.usuario,
      owner: profile.dono,
      tv: Number(account.tv),
      ttlMs,
    });
    return {
      sid: session.sid,
      acesso: access,
      expiraEm: now() + ttlMs,
      refresh: novoRefresh,
      refreshExpiraEm: expiresAt,
      perfil: profile,
    };
  }

  async function authenticate({ token }) {
    const payload = await jwt.verifyAccess(token);
    const session = await repository.sessao(payload.sid);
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

    const account = await repository.porId(session.conta_id);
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
    if (sid) await repository.revogarSessao(sid, now());
  }

  async function logoutEverywhere(contaId) {
    const account = await repository.porId(contaId);
    if (!account) return;
    await repository.definirTv(account.id, Number(account.tv) + 1);
    await repository.revogarSessoesDaConta(account.id, now());
    invalidateProfiles();
  }

  async function loginAsGuest({ nome: rawName, ip }) {
    if (!config.convidados)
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
    if (await repository.porUsuario(name.toLowerCase()))
      throw new AccountError(
        "Esse nome pertence a uma conta. Escolha outro.",
        "credencial",
      );
    // An account's nickname also reserves the name: `@nome` cannot point to
    // a guest who only stopped by.
    if (await repository.porExibicao(displayNameKey(name)))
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


  // ---- identidade: nick e troca de login ---------------------------------

  /**
   * Sets the display name. There is no deadline — the deadline is on login. It cannot
   * repeat another name (or another login): `@nome` in the chat must point to just one
   * person, and no one can impersonate a role.
   */
  async function setDisplayName(contaId, rawValue) {
    const account = await repository.porId(String(contaId ?? ""));
    if (!account) throw new AccountError("Conta não encontrada.", "credencial");
    const displayNameValue = cleanDisplayName(rawValue);
    if (!displayNameValue)
      throw new AccountError(
        "O nome de exibição vai de 2 a 20 caracteres: letras, números, espaço, ponto, hífen ou sublinhado.",
      );
    const key = displayNameKey(displayNameValue);
    if (key !== String(account.exibicao_chave ?? "")) {
      const ocupado = await repository.porExibicao(key);
      if (ocupado && ocupado.id !== account.id)
        throw new AccountError(
          "Já existe alguém com esse nome de exibição.",
          "conflito",
        );
      const otherLogin = await repository.porUsuario(key);
      if (otherLogin && otherLogin.id !== account.id)
        throw new AccountError(
          "Esse nome é o login de outra conta. Escolha outro.",
          "conflito",
        );
    }
    await repository.definirExibicao(account.id, displayNameValue, key);
    invalidateProfiles();
    events.info("conta", `exibição: ${account.usuario} → ${displayNameValue}`, {
      conta: account.id,
    });
    return currentProfile(account.id);
  }

  /**
 * Change login within the deadline (`VERTICE_TROCAR_USUARIO_DIAS`). Ask for password
 * current: a socket left open is not enough to take over someone's account.
 * Google-only account does not have a password to check.
 */
  async function changeUsername(contaId, { usuario: rawUsername, senha: rawPassword, ip }) {
    const account = await repository.porId(String(contaId ?? ""));
    if (!account) throw new AccountError("Conta não encontrada.", "credencial");
    limit(ip, account.usuario);

    const nextAt = nextUsernameChange(account, {
      days: config.trocaDeUsuarioDias,
      now: now(),
    });
    if (nextAt)
      throw new AccountError(
        `O nome de usuário muda a cada ${config.trocaDeUsuarioDias} dias. ` +
          `Faltam ${daysUntil(nextAt, now())} dia(s) — a próxima troca é em ` +
          `${new Date(nextAt).toLocaleDateString("pt-BR")}.`,
        "espera",
      );

    const user = validarUsuario(rawUsername);
    if (user === account.usuario)
      throw new AccountError("Esse já é o seu nome de usuário.");

    if (account.hash && account.sal) {
      if (!rawPassword)
        throw new AccountError(
          "Informe sua senha para trocar o nome de usuário.",
          "credencial",
        );
      if (!(await password.verifyHash(rawPassword, account.sal, account.hash)))
        throw new AccountError("Senha incorreta.", "credencial");
    }

    if (await repository.porUsuario(user))
      throw new AccountError(
        "Essa conta já existe nesta instância.",
        "conflito",
      );
    const displayNameOfOutra = await repository.porExibicao(user);
    if (displayNameOfOutra && displayNameOfOutra.id !== account.id)
      throw new AccountError(
        "Alguém usa esse nome como exibição. Escolha outro.",
        "conflito",
      );

    const previous = account.usuario;
    await repository.definirUsuario(account.id, user, now());
    invalidateProfiles();
    events.info("conta", `login: ${previous} → ${user}`, {
      conta: account.id,
      ip,
    });
    return { usuarioAnterior: previous, perfil: await currentProfile(account.id) };
  }

  /**
 * Records the language chosen by the person. The interface has already changed locally;
 * This call only ensures that the choice accompanies the account on another device.
 */
  async function setLanguage(contaId, value) {
    const account = await repository.porId(String(contaId ?? ""));
    if (!account) throw new AccountError("Conta não encontrada.", "credencial");
    const language = normalizeLanguage(value);
    if (!language)
      throw new AccountError(
        "Idioma inválido. Use pt, en ou es.",
        "validacao",
      );
    await repository.definirIdioma(account.id, language);
    invalidateProfiles();
    return currentProfile(account.id);
  }

  // ---- roles ------------------------------------------------------------
  function require(profile, key) {
    if (!profile || !(profile.dono || can(profile.permissoes, key)))
      throw new AccountError("Você não tem permissão para isso.", "permissao");
  }

  function validatePermissions(profile, list) {
    if (!Array.isArray(list))
      throw new AccountError("Lista de permissões inválida.");
    const cleanValues = [...new Set(list.map(String))];
    for (const key of cleanValues) {
      if (!PERMISSION_KEYS.includes(key))
        throw new AccountError(`Permissão desconhecida: ${key}.`);
      if (!profile.dono && !can(profile.permissoes, key))
        throw new AccountError(
          "Você não pode conceder uma permissão que não tem.",
          "permissao",
        );
    }
    return cleanValues;
  }

  function canManageRole(profile, role) {
    if (!profile || !role) return false;
    if (profile.dono) return true;
    return profilePosition(profile) > Number(role.posicao);
  }

  async function listRoles() {
    return (await repository.listarCargos()).map(publicRole);
  }

  async function createRole(profile, { nome: displayName, cor: color, permissoes: permissionSet }) {
    require(profile, "gerenciar_cargos");
    const cleanName = cleanRoleName(displayName);
    if (!cleanName) throw new AccountError("Dê um nome ao cargo.");
    const cleanColor = validColor(color) ? color.toLowerCase() : "#c7f277";
    const perms = validatePermissions(profile, permissionSet ?? []);
    const existentes = await repository.listarCargos();
    if (existentes.length >= 50)
      throw new AccountError("Este servidor já tem cargos demais.");
    const abaixo = existentes
      .filter((role) => Number(role.posicao) < profilePosition(profile))
      .sort((a, b) => Number(b.posicao) - Number(a.posicao));
    const reference = abaixo[0]
      ? Number(abaixo[0].posicao)
      : profilePosition(profile);
    const position = Math.max(1, reference - 1);
    const role = {
      id: ids(),
      nome: cleanName,
      cor: cleanColor,
      posicao: position,
      permissoes: JSON.stringify(perms),
      sistema: 0,
      criada_em: now(),
    };
    await repository.inserirCargo(role);
    invalidateProfiles();
    return publicRole(role);
  }

  async function editRole(profile, { id, nome: displayName, cor: color, permissoes: permissionSet }) {
    require(profile, "gerenciar_cargos");
    const role = await repository.cargo(String(id ?? ""));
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
    await repository.atualizarCargo(role.id, values);
    invalidateProfiles();
    const updated = await repository.cargo(role.id);
    return publicRole(updated);
  }

  async function removeRole(profile, id) {
    require(profile, "gerenciar_cargos");
    const role = await repository.cargo(String(id ?? ""));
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
    const afetados = (await repository.contasDoCargo(role.id)).map(
      (linha) => linha.conta_id,
    );
    await repository.removerVinculosDoCargo(role.id);
    await repository.removerCargo(role.id);
    invalidateProfiles();
    return { id: role.id, afetados };
  }

  async function reorderRoles(profile, ids) {
    require(profile, "gerenciar_cargos");
    if (!Array.isArray(ids) || ids.length === 0)
      throw new AccountError("Ordem inválida.");
    const list = [...new Set(ids.map(String))];
    const roles = await repository.listarCargos();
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
    const base = profile.dono
      ? 900
      : Math.max(1, profilePosition(profile) - 1);
    const positions = list.map((id, indice) => ({
      id,
      posicao: base - indice * 10,
    }));
    if (positions.some((item) => item.posicao <= 0))
      throw new AccountError("Cargos demais para reordenar.");
    await repository.reordenarCargos(positions);
    invalidateProfiles();
    return listRoles();
  }


  // ---- members -----------------------------------------------------------
  function publicMember(account, roleList = []) {
    return {
      contaId: account.id,
      usuario: account.usuario,
      exibicao: displayNameOf(account),
      email: account.email ?? null,
      dono: Boolean(account.dono_em),
      cargos: roleList
        .map(publicRole)
        .filter(Boolean)
        .sort((a, b) => b.posicao - a.posicao),
    };
  }

  async function memberOf(contaId) {
    const account = await repository.porId(contaId);
    if (!account) return null;
    const roles = await repository.cargosDaConta(account.id);
    return publicMember(account, roles);
  }

  async function listMembers(profile) {
    if (
      !profile ||
      (!profile.dono &&
        !can(profile.permissoes, "gerenciar_cargos") &&
        !can(profile.permissoes, "gerenciar_membros"))
    )
      throw new AccountError("Você não tem permissão para isso.", "permissao");

    const [accountRecords, links, roleList] = await Promise.all([
      repository.listarContas(),
      repository.vinculos(),
      repository.listarCargos(),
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
      member.dono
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
 * `montarPerfil`, without email and without a query per account.
 */
  async function profilesByAccount() {
    const [accountRecords, roleList, links] = await Promise.all([
      repository.listarContas(),
      repository.listarCargos(),
      repository.vinculos(),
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
    const accounts = await repository.listarContas();
    return accounts
      .map((account) => ({
        contaId: account.id,
        usuario: account.usuario,
        exibicao: displayNameOf(account),
        dono: Boolean(account.dono_em),
      }))
      .sort((a, b) => a.usuario.localeCompare(b.usuario, "pt-BR"));
  }

  async function assignRole(profile, contaId, cargoId) {
    require(profile, "gerenciar_membros");
    const account = await repository.porId(String(contaId ?? ""));
    if (!account) throw new AccountError("Membro não encontrado.");
    if (account.dono_em)
      throw new AccountError("O Dono não recebe cargos.", "hierarquia");
    const role = await repository.cargo(String(cargoId ?? ""));
    if (!role) throw new AccountError("Cargo não encontrado.");
    if (!canManageRole(profile, role))
      throw new AccountError(
        "Você só pode dar cargos abaixo do seu.",
        "hierarquia",
      );
    const targetRoles = await repository.cargosDaConta(account.id);
    const targetPosition = Math.max(
      0,
      ...targetRoles.map((targetRole) => Number(targetRole.posicao)),
    );
    if (!profile.dono && targetPosition >= profilePosition(profile))
      throw new AccountError(
        "Você não pode gerenciar alguém no seu nível ou acima.",
        "hierarquia",
      );
    await repository.vincular(account.id, role.id, now());
    invalidateProfiles();
    return memberOf(account.id);
  }

  async function removeRoleFrom(profile, contaId, cargoId) {
    require(profile, "gerenciar_membros");
    const account = await repository.porId(String(contaId ?? ""));
    if (!account) throw new AccountError("Membro não encontrado.");
    if (account.dono_em)
      throw new AccountError("O Dono não perde cargos.", "hierarquia");
    const role = await repository.cargo(String(cargoId ?? ""));
    if (!role) throw new AccountError("Cargo não encontrado.");
    if (!canManageRole(profile, role))
      throw new AccountError(
        "Você só pode tirar cargos abaixo do seu.",
        "hierarquia",
      );
    const targetRoles = await repository.cargosDaConta(account.id);
    const targetPosition = Math.max(
      0,
      ...targetRoles.map((targetRole) => Number(targetRole.posicao)),
    );
    if (!profile.dono && targetPosition >= profilePosition(profile))
      throw new AccountError(
        "Você não pode gerenciar alguém no seu nível ou acima.",
        "hierarquia",
      );
    await repository.desvincular(account.id, role.id);
    invalidateProfiles();
    return memberOf(account.id);
  }

  return {
    registrar: register,
    entrar: login,
    entrarComGoogle: loginWithGoogle,
    entrarComoConvidado: loginAsGuest,
    criarDesafio: createChallenge,
    renovar: renew,
    autenticar: authenticate,
    sair: logout,
    sairDeTudo: logoutEverywhere,
    definirExibicao: setDisplayName,
    trocarUsuario: changeUsername,
    definirIdioma: setLanguage,
    perfilAtual: currentProfile,
    perfilDeContaId: profileByAccountId,
    podeConta: canAccount,
    cargoPrincipalDe: mainRoleOf,
    invalidarPerfis: invalidateProfiles,
    listarCargos: listRoles,
    criarCargo: createRole,
    editarCargo: editRole,
    removerCargo: removeRole,
    reordenarCargos: reorderRoles,
    listarMembros: listMembers,
    membrosPublicos: publicMembers,
    perfisDasContas: profilesByAccount,
    atribuirCargo: assignRole,
    retirarCargo: removeRoleFrom,
    membroDe: memberOf,
    limparSessoesVencidas: () =>
      repository.apagarSessoesVencidas(now()),
  };
}

