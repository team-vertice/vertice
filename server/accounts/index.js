// Accounts, roles and sessions module. Single entry point: the server assembles it
// with `createAccounts` and talks only through these hooks:
//
//   aoMensagem(socket, message)   handles login, refresh, identity, roles and members
//   aoDesconectar(socket)         forgets the socket from active sessions
//   aoRetomar(socket)             returns the socket to the session after a disconnect
//   socketPorAcesso(token)        validates the JWT on HTTP routes and finds the socket
//   pode(socket, permissao)       query used by chat and effects
//   cargoPrincipalDe(contaId)     label shown in the sidebar
//   capacidades                   what the client needs to know to draw the screen
//
// From the server, this module only knows the `connections` port (send, all,
// aoDeslogar, aoTrocarNome, anunciarSalas, anunciarSalasPara). It does not import
// rooms, chat, effects or WebSocket.
import { mkdir, readFile, writeFile, chmod } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

import { openDatabase } from "../chat/database.js";
import { can as canPermission, profilePosition } from "./roles.js";
import { createGoogleVerifier } from "./google.js";
import { createJwt } from "./jwt.js";
import { migrations } from "./migrations.js";
import { createRepository } from "./repository.js";
import * as accountPassword from "./password.js";
import { AccountError, createAccountService } from "./service.js";

const CLEANUP_INTERVAL = 60 * 60 * 1000;

const ACCOUNT_TYPES = new Set([
  "register",
  "login",
  "guest",
  "autenticar",
  "renovar",
  "google:desafio",
  "login:google",
  "logout",
  "conta:exibicao",
  "conta:usuario",
  "conta:idioma",
  "cargo:listar",
  "cargo:criar",
  "cargo:editar",
  "cargo:remover",
  "cargo:reordenar",
  "membro:listar",
  "membro:cargos",
  "membro:atribuir",
  "membro:retirar",
]);

/**
 * JWT secret. With Postgres, requiring the variable is the safe behavior:
 * generating a secret per instance would break a deployment with more than one process.
 * In SQLite (development), generates and stores in data/jwt.segredo (0600).
 *
 * Exported because bots sign sessions with the same secret — and with Postgres
 * the same requirement applies to them.
 */
export async function resolveSecret({ secret, dataDir, databaseUrl }) {
  if (secret) {
    if (String(secret).length < 32)
      throw new Error("VERTICE_JWT_SEGREDO must be at least 32 characters long.");
    return secret;
  }
  if (databaseUrl)
    throw new Error(
      "Set VERTICE_JWT_SEGREDO (32 characters or more) when DATABASE_URL is set.",
    );
  const file = join(dataDir, "jwt.segredo");
  try {
    const read = (await readFile(file, "utf8")).trim();
    if (read.length >= 32) return read;
  } catch {
    /* primeira partida */
  }
  const newItem = randomBytes(48).toString("base64url");
  await mkdir(dataDir, { recursive: true });
  await writeFile(file, newItem, { mode: 0o600 });
  await chmod(file, 0o600).catch(() => {});
  console.warn(
    "[accounts] JWT secret generated at data/jwt.segredo; set VERTICE_JWT_SEGREDO in production",
  );
  return newItem;
}

/**
 * @param {object} options
 * @param {object} options.connections     { send, all, onLogout }
 * @param {string} options.dataDir        SQLite and secret folder
 * @param {string} [options.databaseUrl]
 * @param {string} [options.secret]
 * @param {string} [options.googleClientId]
 * @param {Function|null} [options.googleVerificador] alternative verifier (tests)
 */
export async function createAccounts({
  connections,
  dataDir,
  databaseUrl,
  databaseFile,
  secret,
  googleClientId = null,
  googleVerifier = null,
  guests = true,
  minPassword = 8,
  accessMinutes = 15,
  refreshDays = 30,
  guestHours = 12,
  usernameChangeDays = 30,
  initialOwner = null,
  now = Date.now,
  log = { info() {}, warning() {}, error() {} },
} = {}) {
  const resolvedSecret = await resolveSecret({
    secret,
    dataDir,
    databaseUrl,
  });
  await mkdir(dataDir, { recursive: true });
  const db = await openDatabase({
    url: databaseUrl,
    file: databaseFile ?? join(dataDir, "contas.sqlite"),
    migrations,
    prefix: "contas",
  });

  const jwt = createJwt({ secret: resolvedSecret, now });
  const google =
    googleVerifier ??
    createGoogleVerifier({ clientId: googleClientId, now });
  const config = {
    guests,
    minPassword,
    accessMinutes,
    refreshDays,
    guestHours,
    usernameChangeDays,
    initialOwner,
  };
  const service = createAccountService({
    repository: createRepository(db),
    jwt,
    password: accountPassword,
    google,
    config,
    now,
    events: {
      info: (...args) => log.info(...args),
      warning: (...args) => log.warning(...args),
      error: (...args) => log.error(...args),
    },
  });

  const activeSessions = new Map();
  const socketsByAccount = new Map();
  const cleanupTimer = setInterval(() => {
    service.cleanExpiredSessions().catch((error) =>
      log.error("contas", `session cleanup: ${error.message}`),
    );
  }, CLEANUP_INTERVAL);
  cleanupTimer.unref();

  const capabilities = {
    modo: "servidor",
    // Room VPN tunnels only exist on a deployed server (accounts module). The
    // desktop's local mode has no persistent identity to enforce the room limit,
    // so the client hides the feature and the server refuses it.
    vpn: true,
    registro: "aberto",
    senhaMinima: minPassword,
    cargos: true,
    convidados: guests,
    google: Boolean(google),
    ...(googleClientId ? { googleClientId } : {}),
    expiracaoAcessoMs: accessMinutes * 60_000,
    expiracaoRefreshMs: refreshDays * 86_400_000,
    expiracaoConvidadoMs: guestHours * 3_600_000,
    trocaDeUsuarioDias: usernameChangeDays,
  };

  // ---- socket state --------------------------------------------------
  function forgetSocket(socket) {
    if (!socket) return;
    if (socket.sid) activeSessions.delete(socket.sid);
    const accountId = socket.conta?.id;
    if (accountId) {
      const set = socketsByAccount.get(accountId);
      set?.delete(socket);
      if (set && set.size === 0) socketsByAccount.delete(accountId);
    }
  }

  function registerSocket(socket, profile, sid) {
    forgetSocket(socket);
    socket.sid = sid;
    socket.conta = profile;
    // The socket carries the name that appears to others: chat, call, list of those who view
    // the channel and mentions use `socket.name`.
    socket.name = profile.exibicao ?? profile.usuario;
    socket.user = profile.id
      ? { id: profile.id, username: profile.usuario }
      : null;
    activeSessions.set(sid, socket);
    if (profile.id) {
      if (!socketsByAccount.has(profile.id))
        socketsByAccount.set(profile.id, new Set());
      socketsByAccount.get(profile.id).add(socket);
    }
  }

  /**
   * Name changed: every socket in this account starts to sign with the new name and the
   * server is warned to correct the room, the list of people and the resume
   * seat — none of that belongs in this module.
   */
  function renameSockets(profile) {
    const set = socketsByAccount.get(profile?.id);
    if (!set) return;
    for (const socket of set) {
      socket.conta = profile;
      socket.name = profile.exibicao ?? profile.usuario;
      connections.onNameChange?.(socket);
    }
  }

  function sendAuthenticated(socket, profile) {
    // The room list was sent before login when no one knew who was: now it goes again, already
    // filtered by profile (guest only sees @all).
    connections.announceRoomsTo?.(socket);
    connections.send(socket, {
      type: "authenticated",
      name: profile.exibicao ?? profile.usuario,
      account: Boolean(profile.id),
      perfil: profile,
    });
  }

  function applySession(socket, result) {
    registerSocket(socket, result.perfil, result.sid);
    sendAuthenticated(socket, result.perfil);
    connections.send(socket, {
      type: "auth",
      acesso: result.acesso,
      expiraEm: result.expiraEm,
      ...(result.refresh
        ? {
            refresh: result.refresh,
            refreshExpiraEm: result.refreshExpiraEm,
          }
        : {}),
      perfil: result.perfil,
    });
  }

  async function profileOfSocket(socket, reason = "gerenciar cargos") {
    if (!socket.conta?.id)
      throw new AccountError(`Entre com uma conta para ${reason}.`, "permissao");
    return service.currentProfile(socket.conta.id);
  }

  async function resyncProfiles() {
    for (const [accountId, set] of socketsByAccount) {
      const profile = await service.profileByAccountId(accountId);
      if (!profile) continue;
      for (const socket of set) {
        socket.conta = profile;
        connections.send(socket, { type: "conta:perfil", perfil: profile });
        connections.peerUpdated?.(socket);
      }
    }
    // The job tag in the room list is derived from the profile: without a new `rooms`, anyone
    // who is already connected would continue to see the old label.
    connections.announceRooms?.();
  }

  async function announceRoles() {
    const roles = await service.listRoles();
    for (const socket of connections.all()) {
      if (!socket.conta) continue;
      connections.send(socket, {
        type: "cargo:lista",
        cargos: roles,
        meuCargoMaximo: profilePosition(socket.conta),
      });
    }
  }

  function managesMembers(profile) {
    return Boolean(
      profile &&
        (profile.dono ||
          canPermission(profile.permissoes, "gerenciar_cargos") ||
          canPermission(profile.permissoes, "gerenciar_membros")),
    );
  }

  async function announceMembers() {
    for (const socket of connections.all()) {
      if (!managesMembers(socket.conta)) continue;
      try {
        const members = await service.listMembers(socket.conta);
        connections.send(socket, { type: "membro:lista", membros: members });
      } catch {
        /*
         * role/permission changed midway: the next write corrects
         */
      }
    }
  }

  function respondError(socket, kind, error) {
    const known = error instanceof AccountError;
    if (!known) log.error("contas", `${kind}: ${error.message}`);
    const message = known
      ? error.message
      : "Não consegui concluir; tente de novo.";
    if (
      kind.startsWith("cargo:") ||
      kind.startsWith("membro:") ||
      kind.startsWith("conta:")
    ) {
      // `origem` lets each screen know which error is theirs: roles and identity share the
      // same `conta:erro` event.
      connections.send(socket, {
        type: "conta:erro",
        message: message,
        codigo: known ? error.code : "interno",
        origem: kind,
      });
      return;
    }
    connections.send(socket, { type: "auth-error", message: message });
    if (kind === "renovar" || kind === "autenticar") {
      // A refused refresh/access terminates the socket session as well: whoever ignores
      // the warning does not keep chatting with the old identity.
      connections.onLogout?.(socket);
      forgetSocket(socket);
      socket.name = null;
      socket.user = null;
      socket.conta = null;
      socket.sid = null;
      socket.token = null;
      connections.send(socket, {
        type: "sessao-expirada",
        motivo: known && error.codigo === "reuso" ? "reuso" : "expirada",
      });
    }
  }


  // ---- mensagens ----------------------------------------------------------
  async function onMessage(socket, message) {
    const kind = String(message?.type ?? "");
    if (!ACCOUNT_TYPES.has(kind)) return false;
    try {
      switch (kind) {
        case "register":
          applySession(
            socket,
            await service.register({
              usuario: message.username,
              senha: message.password,
              ip: socket.ip,
            }),
          );
          return true;
        case "login":
          applySession(
            socket,
            await service.login({
              usuario: message.username,
              senha: message.password,
              ip: socket.ip,
            }),
          );
          return true;
        case "guest":
          applySession(
            socket,
            await service.loginAsGuest({
              nome: message.name,
              ip: socket.ip,
            }),
          );
          return true;
        case "google:desafio":
          connections.send(socket, {
            type: "google:desafio",
            desafio: service.createChallenge(
              socket.ip,
              message.nonce,
              socket.id,
            ),
          });
          return true;
        case "login:google":
          applySession(
            socket,
            await service.loginWithGoogle({
              credencial: message.credencial,
              desafio: message.desafio,
              ip: socket.ip,
              socketId: socket.id,
            }),
          );
          return true;
        case "autenticar": {
          const result = await service.authenticate({
            token: message.token,
          });
          registerSocket(socket, result.perfil, result.sid);
          sendAuthenticated(socket, result.perfil);
          return true;
        }
        case "renovar":
          applySession(
            socket,
            await service.renew({
              refresh: message.refresh,
              ip: socket.ip,
            }),
          );
          return true;
        case "logout": {
          const sid = socket.sid;
          await service.logout(sid);
          if (sid) activeSessions.delete(sid);
          connections.onLogout?.(socket);
          forgetSocket(socket);
          socket.name = null;
          socket.user = null;
          socket.conta = null;
          socket.sid = null;
          socket.token = null;
          connections.send(socket, { type: "deslogado" });
          return true;
        }
        case "conta:exibicao": {
          const profile = await profileOfSocket(socket, "mudar seus dados");
          const newItem = await service.setDisplayName(
            profile.id,
            message.exibicao,
          );
          renameSockets(newItem);
          // The new profile (with the nickname) goes to all sockets in the account — and
          // the list of viewers already comes out with the right name.
          await resyncProfiles();
          await announceMembers();
          return true;
        }
        case "conta:usuario": {
          const profile = await profileOfSocket(socket, "mudar seus dados");
          const { perfil: newValue } = await service.changeUsername(profile.id, {
            usuario: message.usuario,
            senha: message.senha,
            ip: socket.ip,
          });
          renameSockets(newValue);
          await resyncProfiles();
          await announceRoles();
          await announceMembers();
          return true;
        }
        case "conta:idioma": {
          const profile = await profileOfSocket(socket, "mudar seus dados");
          const newItem = await service.setLanguage(
            profile.id,
            message.idioma,
          );
          // The new profile (with the language) goes to all sockets in the account.
          renameSockets(newItem);
          await resyncProfiles();
          return true;
        }
        case "cargo:listar": {
          const roles = await service.listRoles();
          connections.send(socket, {
            type: "cargo:lista",
            cargos: roles,
            meuCargoMaximo: profilePosition(socket.conta),
          });
          return true;
        }
        case "cargo:criar": {
          const profile = await profileOfSocket(socket);
          const role = await service.createRole(profile, {
            nome: message.nome,
            cor: message.cor,
            permissoes: message.permissoes,
          });
          connections.send(socket, { type: "cargo:criado", cargo: role });
          await resyncProfiles();
          await announceRoles();
          return true;
        }
        case "cargo:editar": {
          const profile = await profileOfSocket(socket);
          const role = await service.editRole(profile, {
            id: message.id,
            nome: message.nome,
            cor: message.cor,
            permissoes: message.permissoes,
          });
          connections.send(socket, { type: "cargo:atualizado", cargo: role });
          await resyncProfiles();
          await announceRoles();
          await announceMembers();
          return true;
        }
        case "cargo:remover": {
          const profile = await profileOfSocket(socket);
          const result = await service.removeRole(profile, message.id);
          connections.send(socket, {
            type: "cargo:removido",
            id: result.id,
          });
          await resyncProfiles();
          await announceRoles();
          await announceMembers();
          return true;
        }
        case "cargo:reordenar": {
          const profile = await profileOfSocket(socket);
          await service.reorderRoles(profile, message.ids);
          await resyncProfiles();
          await announceRoles();
          await announceMembers();
          return true;
        }


        case "membro:listar": {
          const profile = await profileOfSocket(socket);
          const members = await service.listMembers(profile);
          connections.send(socket, { type: "membro:lista", membros: members });
          return true;
        }
        case "membro:cargos": {
          await profileOfSocket(socket);
          const member = await service.memberOf(message.contaId);
          if (!member) throw new AccountError("Membro não encontrado.");
          connections.send(socket, { type: "membro:atualizado", membro: member });
          return true;
        }
        case "membro:atribuir":
        case "membro:retirar": {
          const profile = await profileOfSocket(socket);
          const member =
            kind === "membro:atribuir"
              ? await service.assignRole(
                  profile,
                  message.contaId,
                  message.cargoId,
                )
              : await service.removeRoleFrom(
                  profile,
                  message.contaId,
                  message.cargoId,
                );
          connections.send(socket, { type: "membro:atualizado", membro: member });
          await resyncProfiles();
          await announceRoles();
          await announceMembers();
          return true;
        }
      }
    } catch (cause) {
      respondError(socket, kind, cause);
      return true;
    }
    return false;
  }

  async function socketByAccess(token) {
    try {
      const result = await service.authenticate({ token });
      return activeSessions.get(result.sid) ?? null;
    } catch {
      return null;
    }
  }

  function can(socket, key) {
    const profile = socket?.conta;
    if (!profile) return false;
    return Boolean(profile.dono || canPermission(profile.permissoes, key));
  }

  // ---- painel administrativo ---------------------------------------------

  async function adminUpdate(accountId, changes = {}) {
    if (changes.exibicao !== undefined) {
      const profile = await service.setDisplayName(accountId, changes.exibicao);
      renameSockets(profile);
      await resyncProfiles();
      await announceMembers();
    }
    if (changes.usuario !== undefined) {
      const profile = await service.adminChangeUsername(accountId, changes.usuario);
      renameSockets(profile);
      await resyncProfiles();
      await announceMembers();
    }
    if (changes.senha !== undefined) {
      await service.adminResetPassword(accountId, changes.senha);
      // The new password must take effect now: close live sockets too, not
      // only invalidate refresh tokens for the next reconnect.
      for (const socket of [...(socketsByAccount.get(String(accountId)) ?? [])]) {
        connections.onLogout?.(socket);
        connections.send(socket, { type: "sessao-expirada", motivo: "revogada" });
        forgetSocket(socket);
        socket.name = null;
        socket.user = null;
        socket.conta = null;
        socket.sid = null;
        socket.token = null;
      }
    }
    return service.adminAccount(accountId);
  }

  return {
    capabilities,
    onMessage,
    onDisconnect: (socket) => forgetSocket(socket),
    /**
     * After `retomar` (resume): the account session remains the same.
     */
    onResume: async (socket) => {
      if (!socket?.sid || !socket?.conta) return;
      let profile = socket.conta;
      if (profile.id)
        profile = (await service.profileByAccountId(profile.id)) ?? profile;
      registerSocket(socket, profile, socket.sid);
    },
    profileOf: (socket) => socket?.conta ?? null,
    can,
    // Lists for the room permissions screen: role names are public (role:list is
    // available to any authenticated user) and the member list is lean.
    publicRoles: () => service.listRoles(),
    publicMembers: () => service.publicMembers(),
    /**
     * Profile of all accounts: this is the list of who can see a channel.
     */
    profilesByAccount: () => service.profilesByAccount(),
    /**
     * Updates the avatar of an account and re-announces the profile and rooms.
     */
    async setAvatar(accountId, data) {
      const profile = await service.setAvatar(accountId, data);
      await resyncProfiles();
      // The avatar also appears in the roles member list; refresh it for managers.
      await announceMembers();
      return profile;
    },
    /**
     * Is anyone connected with this account now?
     */
    isOnline: (accountId) => Boolean(accountId && socketsByAccount.has(accountId)),
    adminList: async () =>
      (await service.listAccountsForAdmin()).map((user) => ({
        ...user,
        online: Boolean(socketsByAccount.has(user.id)),
      })),
    adminUpdate: adminUpdate,
    mainRoleOf: (accountId) => service.mainRoleOf(accountId),
    rolesOf: (accountId) => service.rolesOf(accountId),
    socketByAccess,
    close: async () => {
      clearInterval(cleanupTimer);
      await db.destroy();
    },
    // Extra surface for testing and diagnosis; the server does not use it.
    service,
    db,
  };
}
