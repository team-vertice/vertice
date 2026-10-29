// Account, session, guest and roles rules. Does not know WebSocket or HTTP:
// receives repository, JWT, password hash, and a clock. The transport adapter
// (index.js) is what converts this into messages.
import { randomBytes, randomUUID, createHash } from "node:crypto";
import {
  CARGO_MEMBRO,
  CHAVES_DE_PERMISSAO,
  cargoPrincipal,
  cargoPublico,
  corValida,
  expandirPermissoes,
  limparNomeDeCargo,
  pode,
  posicaoDoPerfil,
} from "./roles.js";
import { normalizarIdioma } from "../config/language.js";
import {
  chaveDeExibicao,
  diasAte,
  exibicaoDe,
  limparExibicao,
  proximaTrocaDeUsuario,
} from "./identity.js";

const USUARIO = /^[a-z0-9_.-]{3,20}$/;
const VALIDADE_DO_DESAFIO_MS = 5 * 60 * 1000;
const MAXIMO_DE_DESAFIOS = 10_000;
const SENHA_MAXIMA = 200;

export class ErroDeConta extends Error {
  constructor(message, codigo = "validacao") {
    super(message);
    this.name = "ErroDeConta";
    this.codigo = codigo;
  }
}

const resumo = (text) =>
  createHash("sha256").update(String(text)).digest("hex");

/**
 * Token bucket per key: holds repeated attempts without crashing NAT.
 */
function criarBalde({ capacidade = 8, recargaMs = 60_000, agora = Date.now }) {
  const baldes = new Map();
  return function consumir(key) {
    const instante = agora();
    let balde = baldes.get(key);
    if (!balde) {
      balde = { fichas: capacidade, em: instante };
      baldes.set(key, balde);
    }
    const recargas = Math.floor((instante - balde.em) / recargaMs);
    if (recargas > 0) {
      balde.fichas = Math.min(capacidade, balde.fichas + recargas);
      balde.em = instante;
    }
    if (balde.fichas <= 0) return false;
    balde.fichas -= 1;
    return true;
  };
}

export function criarServicoDeContas({
  repositorio,
  jwt,
  senha,
  google = null,
  config,
  agora = Date.now,
  eventos = { info() {}, aviso() {}, erro() {} },
  ids = randomUUID,
}) {
  const permitirPorIp = criarBalde({ capacidade: 30, agora });
  const permitirPorIdentidade = criarBalde({ capacidade: 5, agora });
  const desafios = new Map();
  const perfis = new Map();

  function limitar(ip, identificador) {
    const key = `${ip ?? "?"}|${String(identificador ?? "").toLowerCase()}`;
    if (!permitirPorIp(ip ?? "?") || !permitirPorIdentidade(key))
      throw new ErroDeConta(
        "Muitas tentativas. Espere um minuto e tente de novo.",
        "limite",
      );
  }

  function validarUsuario(bruto) {
    const user = String(bruto ?? "").trim().toLowerCase();
    if (!USUARIO.test(user))
      throw new ErroDeConta(
        "Use um nome de 3 a 20 caracteres, com letras, números, ponto, hífen ou sublinhado.",
      );
    return user;
  }

  function validarSenha(bruto) {
    const value = String(bruto ?? "");
    if (value.length < config.senhaMinima)
      throw new ErroDeConta(
        `A senha precisa de ${config.senhaMinima} caracteres ou mais.`,
      );
    if (value.length > SENHA_MAXIMA)
      throw new ErroDeConta("A senha é longa demais.");
    return value;
  }

  /**
 * How long will it take to change your username. Go to the profile to
 * the account screen doesn't need to guess the deadline — the server is the one who knows.
 */
  function trocaDeUsuario(account) {
    const proximaEm = proximaTrocaDeUsuario(account, {
      dias: config.trocaDeUsuarioDias,
      agora: agora(),
    });
    return {
      dias: config.trocaDeUsuarioDias,
      proximaEm,
      faltamDias: diasAte(proximaEm, agora()),
    };
  }

  /**
 * Profile is what the client sees and what the server uses to authorize.
 */
  async function montarPerfil(account) {
    if (!account) return null;
    const roles = (await repositorio.cargosDaConta(account.id))
      .map(cargoPublico)
      .filter(Boolean)
      .sort((a, b) => b.posicao - a.posicao);
    const brutas = roles.flatMap((role) => role.permissoes);
    const permissions = account.dono_em
      ? [...CHAVES_DE_PERMISSAO]
      : expandirPermissoes(brutas);
    return {
      id: account.id,
      usuario: account.usuario,
      // `usuario` is the login; `exibicao` is the name that others see.
      exibicao: exibicaoDe(account),
      email: account.email ?? null,
      // Null = inherits the instance's default language.
      idioma: normalizarIdioma(account.idioma) ?? null,
      dono: Boolean(account.dono_em),
      convidado: false,
      // Google-only account does not have a password: the screen hides the field when changing the login.
      comSenha: Boolean(account.hash),
      cargos: roles,
      permissoes: permissions,
      troca: trocaDeUsuario(account),
      tv: Number(account.tv) || 0,
    };
  }

  function guardarPerfil(perfil) {
    if (perfil?.id) perfis.set(perfil.id, perfil);
    return perfil;
  }

  function invalidarPerfis() {
    perfis.clear();
  }

  async function perfilDeContaId(contaId) {
    if (!contaId) return null;
    if (perfis.has(contaId)) return perfis.get(contaId);
    const account = await repositorio.porId(contaId);
    if (!account) return null;
    return guardarPerfil(await montarPerfil(account));
  }

  async function perfilAtual(contaId) {
    const account = await repositorio.porId(contaId);
    if (!account) throw new ErroDeConta("Conta não encontrada.", "credencial");
    return guardarPerfil(await montarPerfil(account));
  }

  function cargoPrincipalDe(contaId) {
    const perfil = perfis.get(contaId);
    if (!perfil) return null;
    if (perfil.dono)
      return { nome: "Dono", cor: "#f0c674", dono: true };
    return perfil.cargos[0]
      ? { nome: perfil.cargos[0].nome, cor: perfil.cargos[0].cor }
      : null;
  }

  async function podeConta(contaId, key) {
    const perfil = await perfilDeContaId(contaId);
    return Boolean(perfil && (perfil.dono || pode(perfil.permissoes, key)));
  }

  // ---- sessions -----------------------------------------------------------
  async function abrirSessao(account, perfil, { papel, ip, agente }) {
    const instante = agora();
    const sid = randomUUID();
    const convidado = papel === "convidado";
    const expiraEm = convidado
      ? instante + config.horasDeConvidado * 3_600_000
      : instante + config.diasDeRefresh * 86_400_000;
    const refresh = convidado ? null : randomBytes(32).toString("base64url");
    const tv = Number(account?.tv) || 0;

    await repositorio.inserirSessao({
      sid,
      conta_id: account?.id ?? null,
      papel,
      refresh_hash: refresh ? resumo(refresh) : null,
      anterior_hash: null,
      geracao: 0,
      criada_em: instante,
      expira_em: expiraEm,
      revogada_em: null,
      tv,
      ip: ip ?? null,
      agente: agente ?? null,
    });

    const ttlMs = convidado
      ? config.horasDeConvidado * 3_600_000
      : config.minutosDeAcesso * 60_000;
    const acesso = await jwt.assinarAcesso({
      contaId: account?.id ?? null,
      sid,
      papel,
      usuario: perfil.usuario,
      dono: perfil.dono,
      tv,
      ttlMs,
    });

    return {
      sid,
      acesso,
      expiraEm: instante + ttlMs,
      refresh,
      refreshExpiraEm: expiraEm,
      perfil,
    };
  }

  async function garantirDono(account) {
    if (!account) return account;
    const owner = await repositorio.dono();
    if (owner) return account;
    if (config.donoInicial && config.donoInicial !== account.usuario) return account;
    const em = agora();
    await repositorio.definirDono(account.id, em);
    // First two accounts registered at the same time: whoever is first on the
    // order of `dono_em` is the Owner; the other misses the mark.
    const escolhido = await repositorio.dono();
    if (escolhido?.id !== account.id) {
      await repositorio.definirDono(account.id, null);
      account.dono_em = null;
      return account;
    }
    account.dono_em = em;
    invalidarPerfis();
    eventos.info("conta", `dono definido: ${account.usuario}`, {
      conta: account.id,
    });
    return account;
  }

  // ---- Prohibited -----------------------------------------------------------
  async function registrar({ usuario: usuarioBruto, senha: senhaBruta, ip }) {
    limitar(ip, usuarioBruto);
    const user = validarUsuario(usuarioBruto);
    const senhaLimpa = validarSenha(senhaBruta);
    if (await repositorio.porUsuario(user))
      throw new ErroDeConta("Essa conta já existe nesta instância.");

    const { sal, hash } = await senha.criarHash(senhaLimpa);
    const account = {
      id: ids(),
      usuario: user,
      sal,
      hash,
      email: null,
      criada_em: agora(),
      dono_em: null,
      desativada_em: null,
      tv: 0,
    };
    await repositorio.inserirConta(account);
    await repositorio.vincular(account.id, CARGO_MEMBRO, agora());
    await garantirDono(account);
    const perfil = guardarPerfil(await montarPerfil(account));
    eventos.info("conta", `conta criada: ${user}`, { conta: account.id, ip });
    return abrirSessao(account, perfil, { papel: "conta", ip });
  }

  async function entrar({ usuario: usuarioBruto, senha: senhaBruta, ip }) {
    const user = String(usuarioBruto ?? "").trim().toLowerCase();
    limitar(ip, user);
    const account = await repositorio.porUsuario(user);
    // Even without an account, the cost of scrypt is paid: time does not betray the name.
    if (!account?.hash || !account?.sal || account.desativada_em) {
      await senha.gastarTempoDeVerificacao();
      throw new ErroDeConta("Nome ou senha incorretos.", "credencial");
    }
    if (!(await senha.conferirHash(senhaBruta, account.sal, account.hash))) {
      eventos.aviso("conta", `login recusado: ${user}`, { ip });
      throw new ErroDeConta("Nome ou senha incorretos.", "credencial");
    }
    await garantirDono(account);
    const perfil = guardarPerfil(await montarPerfil(account));
    eventos.info("conta", `login: ${user}`, { conta: account.id, ip });
    return abrirSessao(account, perfil, { papel: "conta", ip });
  }


  function criarDesafio(ip, nonceSugerido, socketId) {
    // The challenge is only limited by IP: asking for a nonce is not a login attempt.
    if (!permitirPorIp(ip ?? "?"))
      throw new ErroDeConta(
        "Muitas tentativas. Espere um minuto e tente de novo.",
        "limite",
      );
    const instante = agora();
    if (desafios.size > MAXIMO_DE_DESAFIOS) {
      for (const [chave, dados] of desafios)
        if (dados.expira <= instante) desafios.delete(chave);
    }
    // The client can send the nonce they will use in GIS; so there is no
    // round trip request just to match it. Invalid format falls into
    // nonce drawn by the server.
    const sugerido = String(nonceSugerido ?? "");
    const nonce = /^[A-Za-z0-9_-]{16,128}$/.test(sugerido)
      ? sugerido
      : randomBytes(18).toString("base64url");
    // It is stuck with the socket you requested: a nonce is no use for another client.
    desafios.set(nonce, {
      expira: instante + VALIDADE_DO_DESAFIO_MS,
      socketId: socketId ?? null,
    });
    return nonce;
  }

  function consumirDesafio(nonce, socketId) {
    const key = String(nonce ?? "");
    const data = desafios.get(key);
    desafios.delete(key);
    if (!data || data.expira <= agora())
      throw new ErroDeConta(
        "O login com Google expirou. Tente de novo.",
        "credencial",
      );
    if (data.socketId && socketId && data.socketId !== socketId)
      throw new ErroDeConta(
        "O login com Google expirou. Tente de novo.",
        "credencial",
      );
  }

  function usuarioDoGoogle(email, name) {
    const base = String(email?.split("@")[0] ?? name ?? "membro")
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, "")
      .slice(0, 20);
    return base.length >= 3 ? base : "membro";
  }

  async function entrarComGoogle({ credencial, desafio, ip, socketId }) {
    if (!google)
      throw new ErroDeConta(
        "O login com Google não está configurado neste servidor.",
        "credencial",
      );
    limitar(ip, "google");
    consumirDesafio(desafio, socketId);
    let data;
    try {
      data = await google(credencial, { nonceEsperado: desafio });
    } catch (erro) {
      eventos.aviso("conta", "Google recusado", { ip, motivo: erro.message });
      throw new ErroDeConta(
        "Não foi possível entrar com o Google. Tente de novo.",
        "credencial",
      );
    }

    const identidade = await repositorio.identidade("google", data.sujeito);
    let account = identidade
      ? await repositorio.porId(identidade.conta_id)
      : null;

    if (!account) {
      // No automatic email link: one password account with the same
      // Email is not hijacked by whoever controls the Google account.
      let user = usuarioDoGoogle(data.email, data.nome);
      let tentativa = 2;
      while (await repositorio.porUsuario(user)) {
        const sufixo = `-${tentativa++}`;
        user = `${user.slice(0, 20 - sufixo.length)}${sufixo}`;
      }
      account = {
        id: ids(),
        usuario: user,
        sal: null,
        hash: null,
        email: data.email,
        criada_em: agora(),
        dono_em: null,
        desativada_em: null,
        tv: 0,
      };
      await repositorio.inserirConta(account);
      await repositorio.inserirIdentidade({
        provedor: "google",
        sujeito: data.sujeito,
        conta_id: account.id,
        email: data.email,
        nome: data.nome,
        criada_em: agora(),
      });
      await repositorio.vincular(account.id, CARGO_MEMBRO, agora());
      eventos.info("conta", `conta Google criada: ${account.usuario}`, {
        conta: account.id,
        ip,
      });
    } else if (account.desativada_em) {
      throw new ErroDeConta("Esta conta está desativada.", "credencial");
    }

    await garantirDono(account);
    const perfil = guardarPerfil(await montarPerfil(account));
    return abrirSessao(account, perfil, { papel: "conta", ip });
  }

  // ---- renewal and resumption ------------------------------------------------
  async function renovar({ refresh, ip }) {
    if (!refresh)
      throw new ErroDeConta("Sessão expirada. Entre de novo.", "credencial");
    const hash = resumo(refresh);
    const session = await repositorio.sessaoPorRefresh(hash);

    if (!session) {
      // Refresh that has already been rotated returning: copied token signal.
      const usada = await repositorio.sessaoPorAnterior(hash);
      if (usada?.conta_id) {
        await repositorio.revogarSessao(usada.sid, agora());
        const account = await repositorio.porId(usada.conta_id);
        if (account) {
          await repositorio.definirTv(account.id, Number(account.tv) + 1);
          invalidarPerfis();
        }
        eventos.aviso("conta", "refresh reutilizado; sessão revogada", {
          conta: usada.conta_id,
          ip,
        });
        throw new ErroDeConta(
          "Sessão expirada. Entre de novo.",
          "reuso",
        );
      }
      throw new ErroDeConta("Sessão expirada. Entre de novo.", "credencial");
    }

    if (
      session.revogada_em ||
      Number(session.expira_em) <= agora() ||
      session.papel !== "conta" ||
      !session.conta_id
    )
      throw new ErroDeConta("Sessão expirada. Entre de novo.", "credencial");

    const account = await repositorio.porId(session.conta_id);
    if (
      !account ||
      account.desativada_em ||
      Number(account.tv) !== Number(session.tv)
    ) {
      await repositorio.revogarSessao(session.sid, agora());
      throw new ErroDeConta("Sessão encerrada. Entre de novo.", "credencial");
    }

    const novoRefresh = randomBytes(32).toString("base64url");
    const expiraEm = agora() + config.diasDeRefresh * 86_400_000;
    await repositorio.rotacionarSessao(session.sid, {
      refresh_hash: resumo(novoRefresh),
      anterior_hash: session.refresh_hash,
      geracao: Number(session.geracao) + 1,
      expira_em: expiraEm,
      tv: Number(account.tv),
      ip: ip ?? session.ip ?? null,
    });

    const perfil = guardarPerfil(await montarPerfil(account));
    const ttlMs = config.minutosDeAcesso * 60_000;
    const acesso = await jwt.assinarAcesso({
      contaId: account.id,
      sid: session.sid,
      papel: "conta",
      usuario: perfil.usuario,
      dono: perfil.dono,
      tv: Number(account.tv),
      ttlMs,
    });
    return {
      sid: session.sid,
      acesso,
      expiraEm: agora() + ttlMs,
      refresh: novoRefresh,
      refreshExpiraEm: expiraEm,
      perfil,
    };
  }

  async function autenticar({ token }) {
    const payload = await jwt.verificarAcesso(token);
    const session = await repositorio.sessao(payload.sid);
    if (
      !session ||
      session.revogada_em ||
      Number(session.expira_em) <= agora() ||
      session.papel !== payload.papel
    )
      throw new ErroDeConta("Sessão expirada. Entre de novo.", "credencial");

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

    const account = await repositorio.porId(session.conta_id);
    if (
      !account ||
      account.desativada_em ||
      Number(account.tv) !== Number(payload.tv)
    )
      throw new ErroDeConta("Sessão encerrada. Entre de novo.", "credencial");
    const perfil = guardarPerfil(await montarPerfil(account));
    return { sid: session.sid, conta: account, perfil };
  }

  async function sair(sid) {
    if (sid) await repositorio.revogarSessao(sid, agora());
  }

  async function sairDeTudo(contaId) {
    const account = await repositorio.porId(contaId);
    if (!account) return;
    await repositorio.definirTv(account.id, Number(account.tv) + 1);
    await repositorio.revogarSessoesDaConta(account.id, agora());
    invalidarPerfis();
  }

  async function entrarComoConvidado({ nome: nomeBruto, ip }) {
    if (!config.convidados)
      throw new ErroDeConta(
        "Este servidor pede uma conta para entrar.",
        "credencial",
      );
    const name = String(nomeBruto ?? "")
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .trim()
      .slice(0, 20);
    if (name.length < 2)
      throw new ErroDeConta(
        "Informe um nome temporário com pelo menos 2 caracteres.",
      );
    limitar(ip, `convidado:${name}`);
    if (await repositorio.porUsuario(name.toLowerCase()))
      throw new ErroDeConta(
        "Esse nome pertence a uma conta. Escolha outro.",
        "credencial",
      );
    // An account's nickname also reserves the name: `@nome` cannot point to
    // a guest who only stopped by.
    if (await repositorio.porExibicao(chaveDeExibicao(name)))
      throw new ErroDeConta(
        "Esse nome é o de exibição de uma conta. Escolha outro.",
        "credencial",
      );
    const perfil = {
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
    return abrirSessao(null, perfil, { papel: "convidado", ip });
  }


  // ---- identidade: nick e troca de login ---------------------------------

  /**
   * Sets the display name. There is no deadline — the deadline is on login. It cannot
   * repeat another name (or another login): `@nome` in the chat must point to just one
   * person, and no one can impersonate a role.
   */
  async function definirExibicao(contaId, bruta) {
    const account = await repositorio.porId(String(contaId ?? ""));
    if (!account) throw new ErroDeConta("Conta não encontrada.", "credencial");
    const exibicao = limparExibicao(bruta);
    if (!exibicao)
      throw new ErroDeConta(
        "O nome de exibição vai de 2 a 20 caracteres: letras, números, espaço, ponto, hífen ou sublinhado.",
      );
    const key = chaveDeExibicao(exibicao);
    if (key !== String(account.exibicao_chave ?? "")) {
      const ocupado = await repositorio.porExibicao(key);
      if (ocupado && ocupado.id !== account.id)
        throw new ErroDeConta(
          "Já existe alguém com esse nome de exibição.",
          "conflito",
        );
      const loginDeOutra = await repositorio.porUsuario(key);
      if (loginDeOutra && loginDeOutra.id !== account.id)
        throw new ErroDeConta(
          "Esse nome é o login de outra conta. Escolha outro.",
          "conflito",
        );
    }
    await repositorio.definirExibicao(account.id, exibicao, key);
    invalidarPerfis();
    eventos.info("conta", `exibição: ${account.usuario} → ${exibicao}`, {
      conta: account.id,
    });
    return perfilAtual(account.id);
  }

  /**
 * Change login within the deadline (`VERTICE_TROCAR_USUARIO_DIAS`). Ask for password
 * current: a socket left open is not enough to take over someone's account.
 * Google-only account does not have a password to check.
 */
  async function trocarUsuario(contaId, { usuario: usuarioBruto, senha: senhaBruta, ip }) {
    const account = await repositorio.porId(String(contaId ?? ""));
    if (!account) throw new ErroDeConta("Conta não encontrada.", "credencial");
    limitar(ip, account.usuario);

    const proximaEm = proximaTrocaDeUsuario(account, {
      dias: config.trocaDeUsuarioDias,
      agora: agora(),
    });
    if (proximaEm)
      throw new ErroDeConta(
        `O nome de usuário muda a cada ${config.trocaDeUsuarioDias} dias. ` +
          `Faltam ${diasAte(proximaEm, agora())} dia(s) — a próxima troca é em ` +
          `${new Date(proximaEm).toLocaleDateString("pt-BR")}.`,
        "espera",
      );

    const user = validarUsuario(usuarioBruto);
    if (user === account.usuario)
      throw new ErroDeConta("Esse já é o seu nome de usuário.");

    if (account.hash && account.sal) {
      if (!senhaBruta)
        throw new ErroDeConta(
          "Informe sua senha para trocar o nome de usuário.",
          "credencial",
        );
      if (!(await senha.conferirHash(senhaBruta, account.sal, account.hash)))
        throw new ErroDeConta("Senha incorreta.", "credencial");
    }

    if (await repositorio.porUsuario(user))
      throw new ErroDeConta(
        "Essa conta já existe nesta instância.",
        "conflito",
      );
    const exibicaoDeOutra = await repositorio.porExibicao(user);
    if (exibicaoDeOutra && exibicaoDeOutra.id !== account.id)
      throw new ErroDeConta(
        "Alguém usa esse nome como exibição. Escolha outro.",
        "conflito",
      );

    const anterior = account.usuario;
    await repositorio.definirUsuario(account.id, user, agora());
    invalidarPerfis();
    eventos.info("conta", `login: ${anterior} → ${user}`, {
      conta: account.id,
      ip,
    });
    return { usuarioAnterior: anterior, perfil: await perfilAtual(account.id) };
  }

  /**
 * Records the language chosen by the person. The interface has already changed locally;
 * This call only ensures that the choice accompanies the account on another device.
 */
  async function definirIdioma(contaId, value) {
    const account = await repositorio.porId(String(contaId ?? ""));
    if (!account) throw new ErroDeConta("Conta não encontrada.", "credencial");
    const language = normalizarIdioma(value);
    if (!language)
      throw new ErroDeConta(
        "Idioma inválido. Use pt, en ou es.",
        "validacao",
      );
    await repositorio.definirIdioma(account.id, language);
    invalidarPerfis();
    return perfilAtual(account.id);
  }

  // ---- roles ------------------------------------------------------------
  function exigir(perfil, key) {
    if (!perfil || !(perfil.dono || pode(perfil.permissoes, key)))
      throw new ErroDeConta("Você não tem permissão para isso.", "permissao");
  }

  function validarPermissoes(perfil, list) {
    if (!Array.isArray(list))
      throw new ErroDeConta("Lista de permissões inválida.");
    const limpas = [...new Set(list.map(String))];
    for (const key of limpas) {
      if (!CHAVES_DE_PERMISSAO.includes(key))
        throw new ErroDeConta(`Permissão desconhecida: ${key}.`);
      if (!perfil.dono && !pode(perfil.permissoes, key))
        throw new ErroDeConta(
          "Você não pode conceder uma permissão que não tem.",
          "permissao",
        );
    }
    return limpas;
  }

  function podeGerenciarCargo(perfil, role) {
    if (!perfil || !role) return false;
    if (perfil.dono) return true;
    return posicaoDoPerfil(perfil) > Number(role.posicao);
  }

  async function listarCargos() {
    return (await repositorio.listarCargos()).map(cargoPublico);
  }

  async function criarCargo(perfil, { nome, cor, permissoes }) {
    exigir(perfil, "gerenciar_cargos");
    const nomeLimpo = limparNomeDeCargo(nome);
    if (!nomeLimpo) throw new ErroDeConta("Dê um nome ao cargo.");
    const corLimpa = corValida(cor) ? cor.toLowerCase() : "#c7f277";
    const perms = validarPermissoes(perfil, permissoes ?? []);
    const existentes = await repositorio.listarCargos();
    if (existentes.length >= 50)
      throw new ErroDeConta("Este servidor já tem cargos demais.");
    const abaixo = existentes
      .filter((role) => Number(role.posicao) < posicaoDoPerfil(perfil))
      .sort((a, b) => Number(b.posicao) - Number(a.posicao));
    const referencia = abaixo[0]
      ? Number(abaixo[0].posicao)
      : posicaoDoPerfil(perfil);
    const posicao = Math.max(1, referencia - 1);
    const role = {
      id: ids(),
      nome: nomeLimpo,
      cor: corLimpa,
      posicao,
      permissoes: JSON.stringify(perms),
      sistema: 0,
      criada_em: agora(),
    };
    await repositorio.inserirCargo(role);
    invalidarPerfis();
    return cargoPublico(role);
  }

  async function editarCargo(perfil, { id, nome, cor, permissoes }) {
    exigir(perfil, "gerenciar_cargos");
    const role = await repositorio.cargo(String(id ?? ""));
    if (!role) throw new ErroDeConta("Cargo não encontrado.");
    if (!podeGerenciarCargo(perfil, role))
      throw new ErroDeConta(
        "Você só pode editar cargos abaixo do seu.",
        "hierarquia",
      );
    const values = {};
    if (nome !== undefined) {
      const clean = limparNomeDeCargo(nome);
      if (!clean) throw new ErroDeConta("Dê um nome ao cargo.");
      values.nome = clean;
    }
    if (cor !== undefined) {
      if (!corValida(cor)) throw new ErroDeConta("Cor inválida.");
      values.cor = cor.toLowerCase();
    }
    if (permissoes !== undefined)
      values.permissoes = JSON.stringify(
        validarPermissoes(perfil, permissoes),
      );
    if (Object.keys(values).length === 0) return cargoPublico(role);
    await repositorio.atualizarCargo(role.id, values);
    invalidarPerfis();
    const updated = await repositorio.cargo(role.id);
    return cargoPublico(updated);
  }

  async function removerCargo(perfil, id) {
    exigir(perfil, "gerenciar_cargos");
    const role = await repositorio.cargo(String(id ?? ""));
    if (!role) throw new ErroDeConta("Cargo não encontrado.");
    if (role.sistema)
      throw new ErroDeConta(
        "Os cargos iniciais não podem ser apagados; edite-os.",
      );
    if (!podeGerenciarCargo(perfil, role))
      throw new ErroDeConta(
        "Você só pode apagar cargos abaixo do seu.",
        "hierarquia",
      );
    const afetados = (await repositorio.contasDoCargo(role.id)).map(
      (linha) => linha.conta_id,
    );
    await repositorio.removerVinculosDoCargo(role.id);
    await repositorio.removerCargo(role.id);
    invalidarPerfis();
    return { id: role.id, afetados };
  }

  async function reordenarCargos(perfil, ids) {
    exigir(perfil, "gerenciar_cargos");
    if (!Array.isArray(ids) || ids.length === 0)
      throw new ErroDeConta("Ordem inválida.");
    const list = [...new Set(ids.map(String))];
    const roles = await repositorio.listarCargos();
    const porId = new Map(roles.map((role) => [role.id, role]));
    for (const id of list) {
      const role = porId.get(id);
      if (!role) throw new ErroDeConta("Cargo não encontrado.");
      if (!podeGerenciarCargo(perfil, role))
        throw new ErroDeConta(
          "Você só pode reordenar cargos abaixo do seu.",
          "hierarquia",
        );
    }
    const base = perfil.dono
      ? 900
      : Math.max(1, posicaoDoPerfil(perfil) - 1);
    const posicoes = list.map((id, indice) => ({
      id,
      posicao: base - indice * 10,
    }));
    if (posicoes.some((item) => item.posicao <= 0))
      throw new ErroDeConta("Cargos demais para reordenar.");
    await repositorio.reordenarCargos(posicoes);
    invalidarPerfis();
    return listarCargos();
  }


  // ---- members -----------------------------------------------------------
  function membroPublico(account, cargos = []) {
    return {
      contaId: account.id,
      usuario: account.usuario,
      exibicao: exibicaoDe(account),
      email: account.email ?? null,
      dono: Boolean(account.dono_em),
      cargos: cargos
        .map(cargoPublico)
        .filter(Boolean)
        .sort((a, b) => b.posicao - a.posicao),
    };
  }

  async function membroDe(contaId) {
    const account = await repositorio.porId(contaId);
    if (!account) return null;
    const roles = await repositorio.cargosDaConta(account.id);
    return membroPublico(account, roles);
  }

  async function listarMembros(perfil) {
    if (
      !perfil ||
      (!perfil.dono &&
        !pode(perfil.permissoes, "gerenciar_cargos") &&
        !pode(perfil.permissoes, "gerenciar_membros"))
    )
      throw new ErroDeConta("Você não tem permissão para isso.", "permissao");

    const [contas, vinculos, cargos] = await Promise.all([
      repositorio.listarContas(),
      repositorio.vinculos(),
      repositorio.listarCargos(),
    ]);
    const cargoPorId = new Map(cargos.map((role) => [role.id, role]));
    const porConta = new Map();
    for (const vinculo of vinculos) {
      const role = cargoPorId.get(vinculo.cargo_id);
      if (!role) continue;
      const list = porConta.get(vinculo.conta_id) ?? [];
      list.push(role);
      porConta.set(vinculo.conta_id, list);
    }
    const members = contas.map((account) =>
      membroPublico(account, porConta.get(account.id) ?? []),
    );
    const posicaoDoMembro = (member) =>
      member.dono
        ? Infinity
        : Math.max(0, ...member.cargos.map((role) => role.posicao));
    return members.sort(
      (a, b) =>
        posicaoDoMembro(b) - posicaoDoMembro(a) ||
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
  async function perfisDasContas() {
    const [contas, cargos, vinculos] = await Promise.all([
      repositorio.listarContas(),
      repositorio.listarCargos(),
      repositorio.vinculos(),
    ]);
    const cargoPorId = new Map(cargos.map((role) => [role.id, role]));
    const porConta = new Map();
    for (const vinculo of vinculos) {
      const role = cargoPublico(cargoPorId.get(vinculo.cargo_id));
      if (!role) continue;
      porConta.set(vinculo.conta_id, [
        ...(porConta.get(vinculo.conta_id) ?? []),
        role,
      ]);
    }
    return contas
      .map((account) => {
        const meus = (porConta.get(account.id) ?? []).sort(
          (a, b) => Number(b.posicao) - Number(a.posicao),
        );
        const owner = Boolean(account.dono_em);
        const perfil = {
          id: account.id,
          usuario: account.usuario,
          exibicao: exibicaoDe(account),
          email: null,
          dono: owner,
          convidado: false,
          cargos: meus,
          permissoes: owner
            ? [...CHAVES_DE_PERMISSAO]
            : expandirPermissoes(meus.flatMap((role) => role.permissoes)),
          tv: Number(account.tv) || 0,
        };
        guardarPerfil(perfil);
        return {
          contaId: account.id,
          usuario: account.usuario,
          exibicao: perfil.exibicao,
          dono: owner,
          cargo: cargoPrincipal(perfil),
          perfil,
        };
      })
      .sort((a, b) => a.usuario.localeCompare(b.usuario, "pt-BR"));
  }

  async function membrosPublicos() {
    const accounts = await repositorio.listarContas();
    return accounts
      .map((account) => ({
        contaId: account.id,
        usuario: account.usuario,
        exibicao: exibicaoDe(account),
        dono: Boolean(account.dono_em),
      }))
      .sort((a, b) => a.usuario.localeCompare(b.usuario, "pt-BR"));
  }

  async function atribuirCargo(perfil, contaId, cargoId) {
    exigir(perfil, "gerenciar_membros");
    const account = await repositorio.porId(String(contaId ?? ""));
    if (!account) throw new ErroDeConta("Membro não encontrado.");
    if (account.dono_em)
      throw new ErroDeConta("O Dono não recebe cargos.", "hierarquia");
    const role = await repositorio.cargo(String(cargoId ?? ""));
    if (!role) throw new ErroDeConta("Cargo não encontrado.");
    if (!podeGerenciarCargo(perfil, role))
      throw new ErroDeConta(
        "Você só pode dar cargos abaixo do seu.",
        "hierarquia",
      );
    const cargosDoAlvo = await repositorio.cargosDaConta(account.id);
    const posicaoAlvo = Math.max(
      0,
      ...cargosDoAlvo.map((cargoDoAlvo) => Number(cargoDoAlvo.posicao)),
    );
    if (!perfil.dono && posicaoAlvo >= posicaoDoPerfil(perfil))
      throw new ErroDeConta(
        "Você não pode gerenciar alguém no seu nível ou acima.",
        "hierarquia",
      );
    await repositorio.vincular(account.id, role.id, agora());
    invalidarPerfis();
    return membroDe(account.id);
  }

  async function retirarCargo(perfil, contaId, cargoId) {
    exigir(perfil, "gerenciar_membros");
    const account = await repositorio.porId(String(contaId ?? ""));
    if (!account) throw new ErroDeConta("Membro não encontrado.");
    if (account.dono_em)
      throw new ErroDeConta("O Dono não perde cargos.", "hierarquia");
    const role = await repositorio.cargo(String(cargoId ?? ""));
    if (!role) throw new ErroDeConta("Cargo não encontrado.");
    if (!podeGerenciarCargo(perfil, role))
      throw new ErroDeConta(
        "Você só pode tirar cargos abaixo do seu.",
        "hierarquia",
      );
    const cargosDoAlvo = await repositorio.cargosDaConta(account.id);
    const posicaoAlvo = Math.max(
      0,
      ...cargosDoAlvo.map((cargoDoAlvo) => Number(cargoDoAlvo.posicao)),
    );
    if (!perfil.dono && posicaoAlvo >= posicaoDoPerfil(perfil))
      throw new ErroDeConta(
        "Você não pode gerenciar alguém no seu nível ou acima.",
        "hierarquia",
      );
    await repositorio.desvincular(account.id, role.id);
    invalidarPerfis();
    return membroDe(account.id);
  }

  return {
    registrar,
    entrar,
    entrarComGoogle,
    entrarComoConvidado,
    criarDesafio,
    renovar,
    autenticar,
    sair,
    sairDeTudo,
    definirExibicao,
    trocarUsuario,
    definirIdioma,
    perfilAtual,
    perfilDeContaId,
    podeConta,
    cargoPrincipalDe,
    invalidarPerfis,
    listarCargos,
    criarCargo,
    editarCargo,
    removerCargo,
    reordenarCargos,
    listarMembros,
    membrosPublicos,
    perfisDasContas,
    atribuirCargo,
    retirarCargo,
    membroDe,
    limparSessoesVencidas: () =>
      repositorio.apagarSessoesVencidas(agora()),
  };
}

