// Módulo de contas, cargos e sessões. Ponto único de entrada: o servidor monta
// com `criarContas` e conversa só por estes ganchos:
//
//   aoMensagem(socket, mensagem)  trata login, renovação, identidade, cargos e membros
//   aoDesconectar(socket)         esquece o socket das sessões ativas
//   aoRetomar(socket)             devolve o socket à sessão depois de uma queda
//   socketPorAcesso(token)        valida o JWT das rotas HTTP e acha o socket
//   pode(socket, permissao)       consulta usada pelo chat e pelos efeitos
//   cargoPrincipalDe(contaId)     etiqueta exibida na barra lateral
//   capacidades                   o que o cliente precisa saber para desenhar a tela
//
// Do servidor este módulo conhece só a porta `conexoes` (enviar, todos,
// aoDeslogar, aoTrocarNome, anunciarSalas, anunciarSalasPara). Não importa
// salas, chat, efeitos nem WebSocket.
import { mkdir, readFile, writeFile, chmod } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

import { abrirBanco } from "../chat/banco.js";
import { pode as podePermissao, posicaoDoPerfil } from "./cargos.js";
import { criarVerificadorGoogle } from "./google.js";
import { criarJwt } from "./jwt.js";
import { migracoes } from "./migracoes.js";
import { criarRepositorio } from "./repositorio.js";
import * as senhaDeConta from "./senha.js";
import { ErroDeConta, criarServicoDeContas } from "./servico.js";

const INTERVALO_DA_FAXINA = 60 * 60 * 1000;

const TIPOS_DE_CONTA = new Set([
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
 * Segredo do JWT. Com Postgres, exigir a variável é o comportamento seguro:
 * gerar um segredo por instância quebraria um deploy com mais de um processo.
 * Em SQLite (desenvolvimento), gera e guarda em dados/jwt.segredo (0600).
 *
 * Exportado porque os bots assinam sessões com o mesmo segredo — e com Postgres
 * a mesma exigência vale para eles.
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
    "[contas] segredo JWT gerado em dados/jwt.segredo; defina VERTICE_JWT_SEGREDO em produção",
  );
  return newItem;
}

/**
 * @param {object} opcoes
 * @param {object} opcoes.conexoes     { enviar, todos, aoDeslogar }
 * @param {string} opcoes.dados        pasta do SQLite e do segredo
 * @param {string} [opcoes.databaseUrl]
 * @param {string} [opcoes.segredo]
 * @param {string} [opcoes.googleClientId]
 * @param {Function|null} [opcoes.googleVerificador] verificador alternativo (testes)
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
  agora = Date.now,
  registro = { info() {}, aviso() {}, erro() {} },
} = {}) {
  const segredoResolvido = await resolverSegredo({
    segredo,
    dados,
    databaseUrl,
  });
  await mkdir(dados, { recursive: true });
  const db = await abrirBanco({
    url: databaseUrl,
    arquivo: arquivoDoBanco ?? join(dados, "contas.sqlite"),
    migracoes,
    prefixo: "contas",
  });

  const jwt = criarJwt({ segredo: segredoResolvido, agora });
  const google =
    googleVerificador ??
    criarVerificadorGoogle({ clientId: googleClientId, agora });
  const config = {
    convidados,
    senhaMinima,
    minutosDeAcesso,
    diasDeRefresh,
    horasDeConvidado,
    trocaDeUsuarioDias,
    donoInicial,
  };
  const servico = criarServicoDeContas({
    repositorio: criarRepositorio(db),
    jwt,
    senha: senhaDeConta,
    google,
    config,
    agora,
    eventos: registro,
  });

  const sessoesAtivas = new Map();
  const socketsPorConta = new Map();
  const faxina = setInterval(() => {
    servico.limparSessoesVencidas().catch((error) =>
      registro.erro("contas", `faxina de sessões: ${error.message}`),
    );
  }, INTERVALO_DA_FAXINA);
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

  // ---- estado dos sockets -------------------------------------------------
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
    // O socket carrega o nome que aparece para os outros: chat, chamada, lista
    // de quem enxerga o canal e menções usam `socket.name`.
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
   * Nome mudou: todo socket desta conta passa a assinar com o nome novo e o
   * servidor é avisado para corrigir a sala, a lista de pessoas e a vaga de
   * retomada — nada disso pertence a este módulo.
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
    // A lista de salas foi enviada antes do login, quando ninguém sabia quem
    // era: agora vai de novo, já filtrada pelo perfil (convidado só vê @all).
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
      throw new ErroDeConta(`Entre com uma conta para ${motivo}.`, "permissao");
    return servico.perfilAtual(socket.conta.id);
  }

  async function resincronizarPerfis() {
    for (const [contaId, conjunto] of socketsPorConta) {
      const perfil = await servico.perfilDeContaId(contaId);
      if (!perfil) continue;
      for (const socket of conjunto) {
        socket.conta = perfil;
        conexoes.enviar(socket, { type: "conta:perfil", perfil });
      }
    }
    // A etiqueta de cargo na lista de salas é derivada do perfil: sem um novo
    // `rooms`, quem já está conectado continuaria vendo a etiqueta antiga.
    conexoes.anunciarSalas?.();
  }

  async function anunciarCargos() {
    const roles = await servico.listarCargos();
    for (const socket of conexoes.todos()) {
      if (!socket.conta) continue;
      conexoes.enviar(socket, {
        type: "cargo:lista",
        cargos: roles,
        meuCargoMaximo: posicaoDoPerfil(socket.conta),
      });
    }
  }

  function gerenciaMembros(perfil) {
    return Boolean(
      perfil &&
        (perfil.dono ||
          podePermissao(perfil.permissoes, "gerenciar_cargos") ||
          podePermissao(perfil.permissoes, "gerenciar_membros")),
    );
  }

  async function anunciarMembros() {
    for (const socket of conexoes.todos()) {
      if (!gerenciaMembros(socket.conta)) continue;
      try {
        const members = await servico.listarMembros(socket.conta);
        conexoes.enviar(socket, { type: "membro:lista", membros: members });
      } catch {
        /* cargo/permissão mudou no meio: a próxima escrita corrige */
      }
    }
  }

  function responderErro(socket, tipo, error) {
    const conhecido = error instanceof ErroDeConta;
    if (!conhecido) registro.erro("contas", `${tipo}: ${error.message}`);
    const message = conhecido
      ? error.message
      : "Não consegui concluir; tente de novo.";
    if (
      tipo.startsWith("cargo:") ||
      tipo.startsWith("membro:") ||
      tipo.startsWith("conta:")
    ) {
      // `origem` deixa cada tela saber qual erro é dela: cargos e identidade
      // dividem o mesmo `conta:erro`.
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
      // Um refresh/access recusado encerra a sessão do socket também: quem
      // ignora o aviso não continua conversando com a identidade antiga.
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
    if (!TIPOS_DE_CONTA.has(tipo)) return false;
    try {
      switch (tipo) {
        case "register":
          aplicarSessao(
            socket,
            await servico.registrar({
              usuario: message.username,
              senha: message.password,
              ip: socket.ip,
            }),
          );
          return true;
        case "login":
          aplicarSessao(
            socket,
            await servico.entrar({
              usuario: message.username,
              senha: message.password,
              ip: socket.ip,
            }),
          );
          return true;
        case "guest":
          aplicarSessao(
            socket,
            await servico.entrarComoConvidado({
              nome: message.name,
              ip: socket.ip,
            }),
          );
          return true;
        case "google:desafio":
          conexoes.enviar(socket, {
            type: "google:desafio",
            desafio: servico.criarDesafio(
              socket.ip,
              message.nonce,
              socket.id,
            ),
          });
          return true;
        case "login:google":
          aplicarSessao(
            socket,
            await servico.entrarComGoogle({
              credencial: message.credencial,
              desafio: message.desafio,
              ip: socket.ip,
              socketId: socket.id,
            }),
          );
          return true;
        case "autenticar": {
          const resultado = await servico.autenticar({
            token: message.token,
          });
          registrarSocket(socket, resultado.perfil, resultado.sid);
          enviarAutenticado(socket, resultado.perfil);
          return true;
        }
        case "renovar":
          aplicarSessao(
            socket,
            await servico.renovar({
              refresh: message.refresh,
              ip: socket.ip,
            }),
          );
          return true;
        case "logout": {
          const sid = socket.sid;
          await servico.sair(sid);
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
          const newItem = await servico.definirExibicao(
            perfil.id,
            message.exibicao,
          );
          renomearSockets(newItem);
          // O perfil novo (com o nick) vai para todos os sockets da conta — e
          // a lista de quem enxerga já sai com o nome certo.
          await resincronizarPerfis();
          return true;
        }
        case "conta:usuario": {
          const perfil = await perfilDoSocket(socket, "mudar seus dados");
          const { perfil: novo } = await servico.trocarUsuario(perfil.id, {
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
          const newItem = await servico.definirIdioma(
            perfil.id,
            message.idioma,
          );
          // O perfil novo (com o idioma) vai para todos os sockets da conta.
          renomearSockets(newItem);
          await resincronizarPerfis();
          return true;
        }
        case "cargo:listar": {
          const roles = await servico.listarCargos();
          conexoes.enviar(socket, {
            type: "cargo:lista",
            cargos: roles,
            meuCargoMaximo: posicaoDoPerfil(socket.conta),
          });
          return true;
        }
        case "cargo:criar": {
          const perfil = await perfilDoSocket(socket);
          const role = await servico.criarCargo(perfil, {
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
          const role = await servico.editarCargo(perfil, {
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
          const resultado = await servico.removerCargo(perfil, message.id);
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
          await servico.reordenarCargos(perfil, message.ids);
          await resincronizarPerfis();
          await anunciarCargos();
          await anunciarMembros();
          return true;
        }


        case "membro:listar": {
          const perfil = await perfilDoSocket(socket);
          const members = await servico.listarMembros(perfil);
          conexoes.enviar(socket, { type: "membro:lista", membros: members });
          return true;
        }
        case "membro:cargos": {
          await perfilDoSocket(socket);
          const member = await servico.membroDe(message.contaId);
          if (!member) throw new ErroDeConta("Membro não encontrado.");
          conexoes.enviar(socket, { type: "membro:atualizado", membro: member });
          return true;
        }
        case "membro:atribuir":
        case "membro:retirar": {
          const perfil = await perfilDoSocket(socket);
          const member =
            tipo === "membro:atribuir"
              ? await servico.atribuirCargo(
                  perfil,
                  message.contaId,
                  message.cargoId,
                )
              : await servico.retirarCargo(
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
      const resultado = await servico.autenticar({ token });
      return sessoesAtivas.get(resultado.sid) ?? null;
    } catch {
      return null;
    }
  }

  function pode(socket, key) {
    const perfil = socket?.conta;
    if (!perfil) return false;
    return Boolean(perfil.dono || podePermissao(perfil.permissoes, key));
  }

  return {
    capacidades,
    aoMensagem,
    aoDesconectar: (socket) => esquecerSocket(socket),
    /** Depois de `retomar`: a sessão da conta continua a mesma. */
    aoRetomar: async (socket) => {
      if (!socket?.sid || !socket?.conta) return;
      let perfil = socket.conta;
      if (perfil.id)
        perfil = (await servico.perfilDeContaId(perfil.id)) ?? perfil;
      registrarSocket(socket, perfil, socket.sid);
    },
    perfilDe: (socket) => socket?.conta ?? null,
    pode,
    // Listas para a tela de permissões de sala: nomes de cargo são públicos
    // (cargo:listar é de qualquer autenticado) e a de membros é enxuta.
    cargosPublicos: () => servico.listarCargos(),
    membrosPublicos: () => servico.membrosPublicos(),
    /** Perfil de todas as contas: é a lista de quem enxerga um canal. */
    perfisDasContas: () => servico.perfisDasContas(),
    /** Alguém está conectado com esta conta agora? */
    estaOnline: (contaId) => Boolean(contaId && socketsPorConta.has(contaId)),
    cargoPrincipalDe: (contaId) => servico.cargoPrincipalDe(contaId),
    socketPorAcesso,
    encerrar: async () => {
      clearInterval(faxina);
      await db.destroy();
    },
    // Superfície extra para testes e diagnóstico; o servidor não usa.
    servico,
    db,
  };
}
