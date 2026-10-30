// Accounts, roles and sessions module. Single entry point: the server assembles it
// with `criarContas` and talks only through these hooks:
//
//   aoMensagem(socket, message)   handles login, refresh, identity, roles and members
//   aoDesconectar(socket)         forgets the socket from active sessions
//   aoRetomar(socket)             returns the socket to the session after a disconnect
//   socketPorAcesso(token)        validates the JWT on HTTP routes and finds the socket
//   pode(socket, permissao)       query used by chat and effects
//   cargoPrincipalDe(contaId)     label shown in the sidebar
//   capacidades                   what the client needs to know to draw the screen
//
// From the server, this module only knows the `conexoes` port (send, all,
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
export async function resolverSegredo({ segredo, dados, databaseUrl }) {
  if (segredo) {
    if (String(segredo).length < 32)
      throw new Error("VERTICE_JWT_SEGREDO precisa ter 32 caracteres ou mais.");
    return segredo;
  }
  if (databaseUrl)
    throw new Error(
      "Defina VERTICE_JWT_SEGREDO (32 caracteres ou mais) quando há DATABASE_URL.",
    );
  const file = join(dados, "jwt.segredo");
  try {
    const lido = (await readFile(file, "utf8")).trim();
    if (lido.length >= 32) return lido;
  } catch {
    /* primeira partida */
  }
  const newItem = randomBytes(48).toString("base64url");
  await mkdir(dados, { recursive: true });
  await writeFile(file, newItem, { mode: 0o600 });
  await chmod(file, 0o600).catch(() => {});
  console.warn(
    "[accounts] JWT secret generated at dados/jwt.segredo; set VERTICE_JWT_SEGREDO in production",
  );
  return newItem;
}

/**
 * @param {object} opcoes
 * @param {object} opcoes.conexoes     { enviar, todos, aoDeslogar }
 * @param {string} opcoes.dados        SQLite and secret folder
 * @param {string} [opcoes.databaseUrl]
 * @param {string} [opcoes.segredo]
 * @param {string} [opcoes.googleClientId]
 * @param {Function|null} [opcoes.googleVerificador] alternative verifier (tests)
 */
export async function criarContas({
  conexoes,
  dados,
  databaseUrl,
  arquivoDoBanco,
  segredo,
  googleClientId = null,
  googleVerificador = null,
  convidados = true,
  senhaMinima = 8,
  minutosDeAcesso = 15,
  diasDeRefresh = 30,
  horasDeConvidado = 12,
  trocaDeUsuarioDias = 30,
  donoInicial = null,
  now = Date.now,
  registro = { info() {}, aviso() {}, erro() {} },
} = {}) {
  const segredoResolvido = await resolverSegredo({
    segredo,
    dados,
    databaseUrl,
  });
  await mkdir(dados, { recursive: true });
  const db = await openDatabase({
    url: databaseUrl,
    file: arquivoDoBanco ?? join(dados, "contas.sqlite"),
    migrations,
    prefix: "contas",
  });

  const jwt = createJwt({ secret: segredoResolvido, now });
  const google =
    googleVerificador ??
    createGoogleVerifier({ clientId: googleClientId, now });
  const config = {
    convidados,
    senhaMinima,
    minutosDeAcesso,
    diasDeRefresh,
    horasDeConvidado,
    trocaDeUsuarioDias,
    donoInicial,
  };
  const service = createAccountService({
    repository: createRepository(db),
    jwt,
    password: accountPassword,
    google,
    config,
    now,
    events: {
      info: (...args) => registro.info(...args),
      warning: (...args) => registro.aviso(...args),
      error: (...args) => registro.erro(...args),
    },
  });

  const sessoesAtivas = new Map();
  const socketsPorConta = new Map();
  const faxina = setInterval(() => {
    service.limparSessoesVencidas().catch((error) =>
      registro.erro("contas", `session cleanup: ${error.message}`),
    );
  }, CLEANUP_INTERVAL);
  faxina.unref();

  const capacidades = {
    modo: "servidor",
    registro: "aberto",
    senhaMinima,
    cargos: true,
    convidados,
    google: Boolean(google),
    ...(googleClientId ? { googleClientId } : {}),
    expiracaoAcessoMs: minutosDeAcesso * 60_000,
    expiracaoRefreshMs: diasDeRefresh * 86_400_000,
    expiracaoConvidadoMs: horasDeConvidado * 3_600_000,
    trocaDeUsuarioDias,
  };

  // ---- socket state --------------------------------------------------
  function esquecerSocket(socket) {
    if (!socket) return;
    if (socket.sid) sessoesAtivas.delete(socket.sid);
    const contaId = socket.conta?.id;
    if (contaId) {
      const conjunto = socketsPorConta.get(contaId);
      conjunto?.delete(socket);
      if (conjunto && conjunto.size === 0) socketsPorConta.delete(contaId);
    }
  }

  function registrarSocket(socket, perfil, sid) {
    esquecerSocket(socket);
    socket.sid = sid;
    socket.conta = perfil;
    // The socket carries the name that appears to others: chat, call, list of those who view
    // the channel and mentions use `socket.name`.
    socket.name = perfil.exibicao ?? perfil.usuario;
    socket.user = perfil.id
      ? { id: perfil.id, username: perfil.usuario }
      : null;
    sessoesAtivas.set(sid, socket);
    if (perfil.id) {
      if (!socketsPorConta.has(perfil.id))
        socketsPorConta.set(perfil.id, new Set());
      socketsPorConta.get(perfil.id).add(socket);
    }
  }

  /**
   * Name changed: every socket in this account starts to sign with the new name and the
   * server is warned to correct the room, the list of people and the resume
   * seat — none of that belongs in this module.
   */
  function renomearSockets(perfil) {
    const conjunto = socketsPorConta.get(perfil?.id);
    if (!conjunto) return;
    for (const socket of conjunto) {
      socket.conta = perfil;
      socket.name = perfil.exibicao ?? perfil.usuario;
      conexoes.aoTrocarNome?.(socket);
    }
  }

  function enviarAutenticado(socket, perfil) {
    // The room list was sent before login when no one knew who was: now it goes again, already
    // filtered by profile (guest only sees @all).
    conexoes.anunciarSalasPara?.(socket);
    conexoes.enviar(socket, {
      type: "authenticated",
      name: perfil.exibicao ?? perfil.usuario,
      account: Boolean(perfil.id),
      perfil,
    });
  }

  function aplicarSessao(socket, resultado) {
    registrarSocket(socket, resultado.perfil, resultado.sid);
    enviarAutenticado(socket, resultado.perfil);
    conexoes.enviar(socket, {
      type: "auth",
      acesso: resultado.acesso,
      expiraEm: resultado.expiraEm,
      ...(resultado.refresh
        ? {
            refresh: resultado.refresh,
            refreshExpiraEm: resultado.refreshExpiraEm,
          }
        : {}),
      perfil: resultado.perfil,
    });
  }

  async function perfilDoSocket(socket, motivo = "gerenciar cargos") {
    if (!socket.conta?.id)
      throw new AccountError(`Entre com uma conta para ${motivo}.`, "permissao");
    return service.perfilAtual(socket.conta.id);
  }

  async function resincronizarPerfis() {
    for (const [contaId, conjunto] of socketsPorConta) {
      const perfil = await service.perfilDeContaId(contaId);
      if (!perfil) continue;
      for (const socket of conjunto) {
        socket.conta = perfil;
        conexoes.enviar(socket, { type: "conta:perfil", perfil });
      }
    }
    // The job tag in the room list is derived from the profile: without a new `rooms`, anyone
    // who is already connected would continue to see the old label.
    conexoes.anunciarSalas?.();
  }

  async function anunciarCargos() {
    const roles = await service.listarCargos();
    for (const socket of conexoes.todos()) {
      if (!socket.conta) continue;
      conexoes.enviar(socket, {
        type: "cargo:lista",
        cargos: roles,
        meuCargoMaximo: profilePosition(socket.conta),
      });
    }
  }

  function gerenciaMembros(perfil) {
    return Boolean(
      perfil &&
        (perfil.dono ||
          canPermission(perfil.permissoes, "gerenciar_cargos") ||
          canPermission(perfil.permissoes, "gerenciar_membros")),
    );
  }

  async function anunciarMembros() {
    for (const socket of conexoes.todos()) {
      if (!gerenciaMembros(socket.conta)) continue;
      try {
        const members = await service.listarMembros(socket.conta);
        conexoes.enviar(socket, { type: "membro:lista", membros: members });
      } catch {
        /*
         * role/permission changed midway: the next write corrects
         */
      }
    }
  }

  function responderErro(socket, tipo, error) {
    const conhecido = error instanceof AccountError;
    if (!conhecido) registro.erro("contas", `${tipo}: ${error.message}`);
    const message = conhecido
      ? error.message
      : "Não consegui concluir; tente de novo.";
    if (
      tipo.startsWith("cargo:") ||
      tipo.startsWith("membro:") ||
      tipo.startsWith("conta:")
    ) {
      // `origem` lets each screen know which error is theirs: roles and identity share the
      // same `conta:erro` event.
      conexoes.enviar(socket, {
        type: "conta:erro",
        message: message,
        codigo: conhecido ? error.codigo : "interno",
        origem: tipo,
      });
      return;
    }
    conexoes.enviar(socket, { type: "auth-error", message: message });
    if (tipo === "renovar" || tipo === "autenticar") {
      // A refused refresh/access terminates the socket session as well: whoever ignores
      // the warning does not keep chatting with the old identity.
      conexoes.aoDeslogar?.(socket);
      esquecerSocket(socket);
      socket.name = null;
      socket.user = null;
      socket.conta = null;
      socket.sid = null;
      socket.token = null;
      conexoes.enviar(socket, {
        type: "sessao-expirada",
        motivo: conhecido && error.codigo === "reuso" ? "reuso" : "expirada",
      });
    }
  }


  // ---- mensagens ----------------------------------------------------------
  async function aoMensagem(socket, message) {
    const tipo = String(message?.type ?? "");
    if (!ACCOUNT_TYPES.has(tipo)) return false;
    try {
      switch (tipo) {
        case "register":
          aplicarSessao(
            socket,
            await service.registrar({
              usuario: message.username,
              senha: message.password,
              ip: socket.ip,
            }),
          );
          return true;
        case "login":
          aplicarSessao(
            socket,
            await service.entrar({
              usuario: message.username,
              senha: message.password,
              ip: socket.ip,
            }),
          );
          return true;
        case "guest":
          aplicarSessao(
            socket,
            await service.entrarComoConvidado({
              nome: message.name,
              ip: socket.ip,
            }),
          );
          return true;
        case "google:desafio":
          conexoes.enviar(socket, {
            type: "google:desafio",
            desafio: service.criarDesafio(
              socket.ip,
              message.nonce,
              socket.id,
            ),
          });
          return true;
        case "login:google":
          aplicarSessao(
            socket,
            await service.entrarComGoogle({
              credencial: message.credencial,
              desafio: message.desafio,
              ip: socket.ip,
              socketId: socket.id,
            }),
          );
          return true;
        case "autenticar": {
          const resultado = await service.autenticar({
            token: message.token,
          });
          registrarSocket(socket, resultado.perfil, resultado.sid);
          enviarAutenticado(socket, resultado.perfil);
          return true;
        }
        case "renovar":
          aplicarSessao(
            socket,
            await service.renovar({
              refresh: message.refresh,
              ip: socket.ip,
            }),
          );
          return true;
        case "logout": {
          const sid = socket.sid;
          await service.sair(sid);
          if (sid) sessoesAtivas.delete(sid);
          conexoes.aoDeslogar?.(socket);
          esquecerSocket(socket);
          socket.name = null;
          socket.user = null;
          socket.conta = null;
          socket.sid = null;
          socket.token = null;
          conexoes.enviar(socket, { type: "deslogado" });
          return true;
        }
        case "conta:exibicao": {
          const perfil = await perfilDoSocket(socket, "mudar seus dados");
          const newItem = await service.definirExibicao(
            perfil.id,
            message.exibicao,
          );
          renomearSockets(newItem);
          // The new profile (with the nickname) goes to all sockets in the account — and
          // the list of viewers already comes out with the right name.
          await resincronizarPerfis();
          return true;
        }
        case "conta:usuario": {
          const perfil = await perfilDoSocket(socket, "mudar seus dados");
          const { perfil: novo } = await service.trocarUsuario(perfil.id, {
            usuario: message.usuario,
            senha: message.senha,
            ip: socket.ip,
          });
          renomearSockets(novo);
          await resincronizarPerfis();
          await anunciarCargos();
          await anunciarMembros();
          return true;
        }
        case "conta:idioma": {
          const perfil = await perfilDoSocket(socket, "mudar seus dados");
          const newItem = await service.definirIdioma(
            perfil.id,
            message.idioma,
          );
          // The new profile (with the language) goes to all sockets in the account.
          renomearSockets(newItem);
          await resincronizarPerfis();
          return true;
        }
        case "cargo:listar": {
          const roles = await service.listarCargos();
          conexoes.enviar(socket, {
            type: "cargo:lista",
            cargos: roles,
            meuCargoMaximo: profilePosition(socket.conta),
          });
          return true;
        }
        case "cargo:criar": {
          const perfil = await perfilDoSocket(socket);
          const role = await service.criarCargo(perfil, {
            nome: message.nome,
            cor: message.cor,
            permissoes: message.permissoes,
          });
          conexoes.enviar(socket, { type: "cargo:criado", cargo: role });
          await resincronizarPerfis();
          await anunciarCargos();
          return true;
        }
        case "cargo:editar": {
          const perfil = await perfilDoSocket(socket);
          const role = await service.editarCargo(perfil, {
            id: message.id,
            nome: message.nome,
            cor: message.cor,
            permissoes: message.permissoes,
          });
          conexoes.enviar(socket, { type: "cargo:atualizado", cargo: role });
          await resincronizarPerfis();
          await anunciarCargos();
          await anunciarMembros();
          return true;
        }
        case "cargo:remover": {
          const perfil = await perfilDoSocket(socket);
          const resultado = await service.removerCargo(perfil, message.id);
          conexoes.enviar(socket, {
            type: "cargo:removido",
            id: resultado.id,
          });
          await resincronizarPerfis();
          await anunciarCargos();
          await anunciarMembros();
          return true;
        }
        case "cargo:reordenar": {
          const perfil = await perfilDoSocket(socket);
          await service.reordenarCargos(perfil, message.ids);
          await resincronizarPerfis();
          await anunciarCargos();
          await anunciarMembros();
          return true;
        }


        case "membro:listar": {
          const perfil = await perfilDoSocket(socket);
          const members = await service.listarMembros(perfil);
          conexoes.enviar(socket, { type: "membro:lista", membros: members });
          return true;
        }
        case "membro:cargos": {
          await perfilDoSocket(socket);
          const member = await service.membroDe(message.contaId);
          if (!member) throw new AccountError("Membro não encontrado.");
          conexoes.enviar(socket, { type: "membro:atualizado", membro: member });
          return true;
        }
        case "membro:atribuir":
        case "membro:retirar": {
          const perfil = await perfilDoSocket(socket);
          const member =
            tipo === "membro:atribuir"
              ? await service.atribuirCargo(
                  perfil,
                  message.contaId,
                  message.cargoId,
                )
              : await service.retirarCargo(
                  perfil,
                  message.contaId,
                  message.cargoId,
                );
          conexoes.enviar(socket, { type: "membro:atualizado", membro: member });
          await resincronizarPerfis();
          await anunciarCargos();
          await anunciarMembros();
          return true;
        }
      }
    } catch (erro) {
      responderErro(socket, tipo, erro);
      return true;
    }
    return false;
  }

  async function socketPorAcesso(token) {
    try {
      const resultado = await service.autenticar({ token });
      return sessoesAtivas.get(resultado.sid) ?? null;
    } catch {
      return null;
    }
  }

  function pode(socket, key) {
    const perfil = socket?.conta;
    if (!perfil) return false;
    return Boolean(perfil.dono || canPermission(perfil.permissoes, key));
  }

  return {
    capacidades,
    aoMensagem,
    aoDesconectar: (socket) => esquecerSocket(socket),
    /**
     * After `retomar` (resume): the account session remains the same.
     */
    aoRetomar: async (socket) => {
      if (!socket?.sid || !socket?.conta) return;
      let perfil = socket.conta;
      if (perfil.id)
        perfil = (await service.perfilDeContaId(perfil.id)) ?? perfil;
      registrarSocket(socket, perfil, socket.sid);
    },
    perfilDe: (socket) => socket?.conta ?? null,
    pode,
    // Lists for the room permissions screen: role names are public (role:list is
    // available to any authenticated user) and the member list is lean.
    cargosPublicos: () => service.listarCargos(),
    membrosPublicos: () => service.membrosPublicos(),
    /**
     * Profile of all accounts: this is the list of who can see a channel.
     */
    perfisDasContas: () => service.perfisDasContas(),
    /**
     * Is anyone connected with this account now?
     */
    estaOnline: (contaId) => Boolean(contaId && socketsPorConta.has(contaId)),
    cargoPrincipalDe: (contaId) => service.cargoPrincipalDe(contaId),
    socketPorAcesso,
    encerrar: async () => {
      clearInterval(faxina);
      await db.destroy();
    },
    // Extra surface for testing and diagnosis; the server does not use it.
    service,
    db,
  };
}
