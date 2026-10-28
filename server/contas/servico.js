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
} from "./cargos.js";
import { normalizarIdioma } from "../config/idioma.js";
import {
  chaveDeExibicao,
  diasAte,
  exibicaoDe,
  limparExibicao,
  proximaTrocaDeUsuario,
} from "./identidade.js";

const USUARIO = /^[a-z0-9_.-]{3,20}$/;
const VALIDADE_DO_DESAFIO_MS = 5 * 60 * 1000;
const MAXIMO_DE_DESAFIOS = 10_000;
const SENHA_MAXIMA = 200;

export class ErroDeConta extends Error {
  constructor(mensagem, codigo = "validacao") {
    super(mensagem);
    this.name = "ErroDeConta";
    this.codigo = codigo;
  }
}

const resumo = (texto) =>
  createHash("sha256").update(String(texto)).digest("hex");

/**
 * Token bucket per key: holds repeated attempts without crashing NAT.
 */
function criarBalde({ capacidade = 8, recargaMs = 60_000, agora = Date.now }) {
  const baldes = new Map();
  return function consumir(chave) {
    const instante = agora();
    let balde = baldes.get(chave);
    if (!balde) {
      balde = { fichas: capacidade, em: instante };
      baldes.set(chave, balde);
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
    const chave = `${ip ?? "?"}|${String(identificador ?? "").toLowerCase()}`;
    if (!permitirPorIp(ip ?? "?") || !permitirPorIdentidade(chave))
      throw new ErroDeConta(
        "Muitas tentativas. Espere um minuto e tente de novo.",
        "limite",
      );
  }

  function validarUsuario(bruto) {
    const usuario = String(bruto ?? "").trim().toLowerCase();
    if (!USUARIO.test(usuario))
      throw new ErroDeConta(
        "Use um nome de 3 a 20 caracteres, com letras, números, ponto, hífen ou sublinhado.",
      );
    return usuario;
  }

  function validarSenha(bruto) {
    const valor = String(bruto ?? "");
    if (valor.length < config.senhaMinima)
      throw new ErroDeConta(
        `A senha precisa de ${config.senhaMinima} caracteres ou mais.`,
      );
    if (valor.length > SENHA_MAXIMA)
      throw new ErroDeConta("A senha é longa demais.");
    return valor;
  }

  /**
 * How long will it take to change your username. Go to the profile to
 * the account screen doesn't need to guess the deadline — the server is the one who knows.
 */
  function trocaDeUsuario(conta) {
    const proximaEm = proximaTrocaDeUsuario(conta, {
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
  async function montarPerfil(conta) {
    if (!conta) return null;
    const cargos = (await repositorio.cargosDaConta(conta.id))
      .map(cargoPublico)
      .filter(Boolean)
      .sort((a, b) => b.posicao - a.posicao);
    const brutas = cargos.flatMap((cargo) => cargo.permissoes);
    const permissoes = conta.dono_em
      ? [...CHAVES_DE_PERMISSAO]
      : expandirPermissoes(brutas);
    return {
      id: conta.id,
      usuario: conta.usuario,
      // `usuario` is the login; `exibicao` is the name that others see.
      exibicao: exibicaoDe(conta),
      email: conta.email ?? null,
      // Null = inherits the instance's default language.
      idioma: normalizarIdioma(conta.idioma) ?? null,
      dono: Boolean(conta.dono_em),
      convidado: false,
      // Google-only account does not have a password: the screen hides the field when changing the login.
      comSenha: Boolean(conta.hash),
      cargos,
      permissoes,
      troca: trocaDeUsuario(conta),
      tv: Number(conta.tv) || 0,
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
    const conta = await repositorio.porId(contaId);
    if (!conta) return null;
    return guardarPerfil(await montarPerfil(conta));
  }

  async function perfilAtual(contaId) {
    const conta = await repositorio.porId(contaId);
    if (!conta) throw new ErroDeConta("Conta não encontrada.", "credencial");
    return guardarPerfil(await montarPerfil(conta));
  }

  function cargoPrincipalDe(contaId) {
    const perfil = perfis.get(contaId);
    if (!perfil) return null;
    if (perfil.dono) return { nome: "Dono", cor: "#f0c674" };
    return perfil.cargos[0]
      ? { nome: perfil.cargos[0].nome, cor: perfil.cargos[0].cor }
      : null;
  }

  async function podeConta(contaId, chave) {
    const perfil = await perfilDeContaId(contaId);
    return Boolean(perfil && (perfil.dono || pode(perfil.permissoes, chave)));
  }

  // ---- sessions -----------------------------------------------------------
  async function abrirSessao(conta, perfil, { papel, ip, agente }) {
    const instante = agora();
    const sid = randomUUID();
    const convidado = papel === "convidado";
    const expiraEm = convidado
      ? instante + config.horasDeConvidado * 3_600_000
      : instante + config.diasDeRefresh * 86_400_000;
    const refresh = convidado ? null : randomBytes(32).toString("base64url");
    const tv = Number(conta?.tv) || 0;

    await repositorio.inserirSessao({
      sid,
      conta_id: conta?.id ?? null,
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
      contaId: conta?.id ?? null,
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

  async function garantirDono(conta) {
    if (!conta) return conta;
    const dono = await repositorio.dono();
    if (dono) return conta;
    if (config.donoInicial && config.donoInicial !== conta.usuario) return conta;
    const em = agora();
    await repositorio.definirDono(conta.id, em);
    // First two accounts registered at the same time: whoever is first on the
    // order of `dono_em` is the Owner; the other misses the mark.
    const escolhido = await repositorio.dono();
    if (escolhido?.id !== conta.id) {
      await repositorio.definirDono(conta.id, null);
      conta.dono_em = null;
      return conta;
    }
    conta.dono_em = em;
    invalidarPerfis();
    eventos.info("conta", `dono definido: ${conta.usuario}`, {
      conta: conta.id,
    });
    return conta;
  }

  // ---- Prohibited -----------------------------------------------------------
  async function registrar({ usuario: usuarioBruto, senha: senhaBruta, ip }) {
    limitar(ip, usuarioBruto);
    const usuario = validarUsuario(usuarioBruto);
    const senhaLimpa = validarSenha(senhaBruta);
    if (await repositorio.porUsuario(usuario))
      throw new ErroDeConta("Essa conta já existe nesta instância.");

    const { sal, hash } = await senha.criarHash(senhaLimpa);
    const conta = {
      id: ids(),
      usuario,
      sal,
      hash,
      email: null,
      criada_em: agora(),
      dono_em: null,
      desativada_em: null,
      tv: 0,
    };
    await repositorio.inserirConta(conta);
    await repositorio.vincular(conta.id, CARGO_MEMBRO, agora());
    await garantirDono(conta);
    const perfil = guardarPerfil(await montarPerfil(conta));
    eventos.info("conta", `conta criada: ${usuario}`, { conta: conta.id, ip });
    return abrirSessao(conta, perfil, { papel: "conta", ip });
  }

  async function entrar({ usuario: usuarioBruto, senha: senhaBruta, ip }) {
    const usuario = String(usuarioBruto ?? "").trim().toLowerCase();
    limitar(ip, usuario);
    const conta = await repositorio.porUsuario(usuario);
    // Even without an account, the cost of scrypt is paid: time does not betray the name.
    if (!conta?.hash || !conta?.sal || conta.desativada_em) {
      await senha.gastarTempoDeVerificacao();
      throw new ErroDeConta("Nome ou senha incorretos.", "credencial");
    }
    if (!(await senha.conferirHash(senhaBruta, conta.sal, conta.hash))) {
      eventos.aviso("conta", `login recusado: ${usuario}`, { ip });
      throw new ErroDeConta("Nome ou senha incorretos.", "credencial");
    }
    await garantirDono(conta);
    const perfil = guardarPerfil(await montarPerfil(conta));
    eventos.info("conta", `login: ${usuario}`, { conta: conta.id, ip });
    return abrirSessao(conta, perfil, { papel: "conta", ip });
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
    const chave = String(nonce ?? "");
    const dados = desafios.get(chave);
    desafios.delete(chave);
    if (!dados || dados.expira <= agora())
      throw new ErroDeConta(
        "O login com Google expirou. Tente de novo.",
        "credencial",
      );
    if (dados.socketId && socketId && dados.socketId !== socketId)
      throw new ErroDeConta(
        "O login com Google expirou. Tente de novo.",
        "credencial",
      );
  }

  function usuarioDoGoogle(email, nome) {
    const base = String(email?.split("@")[0] ?? nome ?? "membro")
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
    let dados;
    try {
      dados = await google(credencial, { nonceEsperado: desafio });
    } catch (erro) {
      eventos.aviso("conta", "Google recusado", { ip, motivo: erro.message });
      throw new ErroDeConta(
        "Não foi possível entrar com o Google. Tente de novo.",
        "credencial",
      );
    }

    const identidade = await repositorio.identidade("google", dados.sujeito);
    let conta = identidade
      ? await repositorio.porId(identidade.conta_id)
      : null;

    if (!conta) {
      // No automatic email link: one password account with the same
      // Email is not hijacked by whoever controls the Google account.
      let usuario = usuarioDoGoogle(dados.email, dados.nome);
      let tentativa = 2;
      while (await repositorio.porUsuario(usuario)) {
        const sufixo = `-${tentativa++}`;
        usuario = `${usuario.slice(0, 20 - sufixo.length)}${sufixo}`;
      }
      conta = {
        id: ids(),
        usuario,
        sal: null,
        hash: null,
        email: dados.email,
        criada_em: agora(),
        dono_em: null,
        desativada_em: null,
        tv: 0,
      };
      await repositorio.inserirConta(conta);
      await repositorio.inserirIdentidade({
        provedor: "google",
        sujeito: dados.sujeito,
        conta_id: conta.id,
        email: dados.email,
        nome: dados.nome,
        criada_em: agora(),
      });
      await repositorio.vincular(conta.id, CARGO_MEMBRO, agora());
      eventos.info("conta", `conta Google criada: ${conta.usuario}`, {
        conta: conta.id,
        ip,
      });
    } else if (conta.desativada_em) {
      throw new ErroDeConta("Esta conta está desativada.", "credencial");
    }

    await garantirDono(conta);
    const perfil = guardarPerfil(await montarPerfil(conta));
    return abrirSessao(conta, perfil, { papel: "conta", ip });
  }

  // ---- renewal and resumption ------------------------------------------------
  async function renovar({ refresh, ip }) {
    if (!refresh)
      throw new ErroDeConta("Sessão expirada. Entre de novo.", "credencial");
    const hash = resumo(refresh);
    const sessao = await repositorio.sessaoPorRefresh(hash);

    if (!sessao) {
      // Refresh that has already been rotated returning: copied token signal.
      const usada = await repositorio.sessaoPorAnterior(hash);
      if (usada?.conta_id) {
        await repositorio.revogarSessao(usada.sid, agora());
        const conta = await repositorio.porId(usada.conta_id);
        if (conta) {
          await repositorio.definirTv(conta.id, Number(conta.tv) + 1);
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
      sessao.revogada_em ||
      Number(sessao.expira_em) <= agora() ||
      sessao.papel !== "conta" ||
      !sessao.conta_id
    )
      throw new ErroDeConta("Sessão expirada. Entre de novo.", "credencial");

    const conta = await repositorio.porId(sessao.conta_id);
    if (
      !conta ||
      conta.desativada_em ||
      Number(conta.tv) !== Number(sessao.tv)
    ) {
      await repositorio.revogarSessao(sessao.sid, agora());
      throw new ErroDeConta("Sessão encerrada. Entre de novo.", "credencial");
    }

    const novoRefresh = randomBytes(32).toString("base64url");
    const expiraEm = agora() + config.diasDeRefresh * 86_400_000;
    await repositorio.rotacionarSessao(sessao.sid, {
      refresh_hash: resumo(novoRefresh),
      anterior_hash: sessao.refresh_hash,
      geracao: Number(sessao.geracao) + 1,
      expira_em: expiraEm,
      tv: Number(conta.tv),
      ip: ip ?? sessao.ip ?? null,
    });

    const perfil = guardarPerfil(await montarPerfil(conta));
    const ttlMs = config.minutosDeAcesso * 60_000;
    const acesso = await jwt.assinarAcesso({
      contaId: conta.id,
      sid: sessao.sid,
      papel: "conta",
      usuario: perfil.usuario,
      dono: perfil.dono,
      tv: Number(conta.tv),
      ttlMs,
    });
    return {
      sid: sessao.sid,
      acesso,
      expiraEm: agora() + ttlMs,
      refresh: novoRefresh,
      refreshExpiraEm: expiraEm,
      perfil,
    };
  }

  async function autenticar({ token }) {
    const payload = await jwt.verificarAcesso(token);
    const sessao = await repositorio.sessao(payload.sid);
    if (
      !sessao ||
      sessao.revogada_em ||
      Number(sessao.expira_em) <= agora() ||
      sessao.papel !== payload.papel
    )
      throw new ErroDeConta("Sessão expirada. Entre de novo.", "credencial");

    if (payload.papel === "convidado") {
      return {
        sid: sessao.sid,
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

    const conta = await repositorio.porId(sessao.conta_id);
    if (
      !conta ||
      conta.desativada_em ||
      Number(conta.tv) !== Number(payload.tv)
    )
      throw new ErroDeConta("Sessão encerrada. Entre de novo.", "credencial");
    const perfil = guardarPerfil(await montarPerfil(conta));
    return { sid: sessao.sid, conta, perfil };
  }

  async function sair(sid) {
    if (sid) await repositorio.revogarSessao(sid, agora());
  }

  async function sairDeTudo(contaId) {
    const conta = await repositorio.porId(contaId);
    if (!conta) return;
    await repositorio.definirTv(conta.id, Number(conta.tv) + 1);
    await repositorio.revogarSessoesDaConta(conta.id, agora());
    invalidarPerfis();
  }

  async function entrarComoConvidado({ nome: nomeBruto, ip }) {
    if (!config.convidados)
      throw new ErroDeConta(
        "Este servidor pede uma conta para entrar.",
        "credencial",
      );
    const nome = String(nomeBruto ?? "")
      .replace(/[\u0000-\u001f\u007f]/g, "")
      .trim()
      .slice(0, 20);
    if (nome.length < 2)
      throw new ErroDeConta(
        "Informe um nome temporário com pelo menos 2 caracteres.",
      );
    limitar(ip, `convidado:${nome}`);
    if (await repositorio.porUsuario(nome.toLowerCase()))
      throw new ErroDeConta(
        "Esse nome pertence a uma conta. Escolha outro.",
        "credencial",
      );
    // An account's nickname also reserves the name: `@nome` cannot point to
    // a guest who only stopped by.
    if (await repositorio.porExibicao(chaveDeExibicao(nome)))
      throw new ErroDeConta(
        "Esse nome é o de exibição de uma conta. Escolha outro.",
        "credencial",
      );
    const perfil = {
      id: null,
      usuario: nome,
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
 * Sets the display name. There is no deadline — the deadline is upon login. What does he
 * You cannot repeat another name (or another login): `@nome` in the chat you need
 * point to just one person, and no one pretends to have a role.
 */
  async function definirExibicao(contaId, bruta) {
    const conta = await repositorio.porId(String(contaId ?? ""));
    if (!conta) throw new ErroDeConta("Conta não encontrada.", "credencial");
    const exibicao = limparExibicao(bruta);
    if (!exibicao)
      throw new ErroDeConta(
        "O nome de exibição vai de 2 a 20 caracteres: letras, números, espaço, ponto, hífen ou sublinhado.",
      );
    const chave = chaveDeExibicao(exibicao);
    if (chave !== String(conta.exibicao_chave ?? "")) {
      const ocupado = await repositorio.porExibicao(chave);
      if (ocupado && ocupado.id !== conta.id)
        throw new ErroDeConta(
          "Já existe alguém com esse nome de exibição.",
          "conflito",
        );
      const loginDeOutra = await repositorio.porUsuario(chave);
      if (loginDeOutra && loginDeOutra.id !== conta.id)
        throw new ErroDeConta(
          "Esse nome é o login de outra conta. Escolha outro.",
          "conflito",
        );
    }
    await repositorio.definirExibicao(conta.id, exibicao, chave);
    invalidarPerfis();
    eventos.info("conta", `exibição: ${conta.usuario} → ${exibicao}`, {
      conta: conta.id,
    });
    return perfilAtual(conta.id);
  }

  /**
 * Change login within the deadline (`VERTICE_TROCAR_USUARIO_DIAS`). Ask for password
 * current: a socket left open is not enough to take over someone's account.
 * Google-only account does not have a password to check.
 */
  async function trocarUsuario(contaId, { usuario: usuarioBruto, senha: senhaBruta, ip }) {
    const conta = await repositorio.porId(String(contaId ?? ""));
    if (!conta) throw new ErroDeConta("Conta não encontrada.", "credencial");
    limitar(ip, conta.usuario);

    const proximaEm = proximaTrocaDeUsuario(conta, {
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

    const usuario = validarUsuario(usuarioBruto);
    if (usuario === conta.usuario)
      throw new ErroDeConta("Esse já é o seu nome de usuário.");

    if (conta.hash && conta.sal) {
      if (!senhaBruta)
        throw new ErroDeConta(
          "Informe sua senha para trocar o nome de usuário.",
          "credencial",
        );
      if (!(await senha.conferirHash(senhaBruta, conta.sal, conta.hash)))
        throw new ErroDeConta("Senha incorreta.", "credencial");
    }

    if (await repositorio.porUsuario(usuario))
      throw new ErroDeConta(
        "Essa conta já existe nesta instância.",
        "conflito",
      );
    const exibicaoDeOutra = await repositorio.porExibicao(usuario);
    if (exibicaoDeOutra && exibicaoDeOutra.id !== conta.id)
      throw new ErroDeConta(
        "Alguém usa esse nome como exibição. Escolha outro.",
        "conflito",
      );

    const anterior = conta.usuario;
    await repositorio.definirUsuario(conta.id, usuario, agora());
    invalidarPerfis();
    eventos.info("conta", `login: ${anterior} → ${usuario}`, {
      conta: conta.id,
      ip,
    });
    return { usuarioAnterior: anterior, perfil: await perfilAtual(conta.id) };
  }

  /**
 * Records the language chosen by the person. The interface has already changed locally;
 * This call only ensures that the choice accompanies the account on another device.
 */
  async function definirIdioma(contaId, valor) {
    const conta = await repositorio.porId(String(contaId ?? ""));
    if (!conta) throw new ErroDeConta("Conta não encontrada.", "credencial");
    const idioma = normalizarIdioma(valor);
    if (!idioma)
      throw new ErroDeConta(
        "Idioma inválido. Use pt, en ou es.",
        "validacao",
      );
    await repositorio.definirIdioma(conta.id, idioma);
    invalidarPerfis();
    return perfilAtual(conta.id);
  }

  // ---- roles ------------------------------------------------------------
  function exigir(perfil, chave) {
    if (!perfil || !(perfil.dono || pode(perfil.permissoes, chave)))
      throw new ErroDeConta("Você não tem permissão para isso.", "permissao");
  }

  function validarPermissoes(perfil, lista) {
    if (!Array.isArray(lista))
      throw new ErroDeConta("Lista de permissões inválida.");
    const limpas = [...new Set(lista.map(String))];
    for (const chave of limpas) {
      if (!CHAVES_DE_PERMISSAO.includes(chave))
        throw new ErroDeConta(`Permissão desconhecida: ${chave}.`);
      if (!perfil.dono && !pode(perfil.permissoes, chave))
        throw new ErroDeConta(
          "Você não pode conceder uma permissão que não tem.",
          "permissao",
        );
    }
    return limpas;
  }

  function podeGerenciarCargo(perfil, cargo) {
    if (!perfil || !cargo) return false;
    if (perfil.dono) return true;
    return posicaoDoPerfil(perfil) > Number(cargo.posicao);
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
      .filter((cargo) => Number(cargo.posicao) < posicaoDoPerfil(perfil))
      .sort((a, b) => Number(b.posicao) - Number(a.posicao));
    const referencia = abaixo[0]
      ? Number(abaixo[0].posicao)
      : posicaoDoPerfil(perfil);
    const posicao = Math.max(1, referencia - 1);
    const cargo = {
      id: ids(),
      nome: nomeLimpo,
      cor: corLimpa,
      posicao,
      permissoes: JSON.stringify(perms),
      sistema: 0,
      criada_em: agora(),
    };
    await repositorio.inserirCargo(cargo);
    invalidarPerfis();
    return cargoPublico(cargo);
  }

  async function editarCargo(perfil, { id, nome, cor, permissoes }) {
    exigir(perfil, "gerenciar_cargos");
    const cargo = await repositorio.cargo(String(id ?? ""));
    if (!cargo) throw new ErroDeConta("Cargo não encontrado.");
    if (!podeGerenciarCargo(perfil, cargo))
      throw new ErroDeConta(
        "Você só pode editar cargos abaixo do seu.",
        "hierarquia",
      );
    const valores = {};
    if (nome !== undefined) {
      const limpo = limparNomeDeCargo(nome);
      if (!limpo) throw new ErroDeConta("Dê um nome ao cargo.");
      valores.nome = limpo;
    }
    if (cor !== undefined) {
      if (!corValida(cor)) throw new ErroDeConta("Cor inválida.");
      valores.cor = cor.toLowerCase();
    }
    if (permissoes !== undefined)
      valores.permissoes = JSON.stringify(
        validarPermissoes(perfil, permissoes),
      );
    if (Object.keys(valores).length === 0) return cargoPublico(cargo);
    await repositorio.atualizarCargo(cargo.id, valores);
    invalidarPerfis();
    const atualizado = await repositorio.cargo(cargo.id);
    return cargoPublico(atualizado);
  }

  async function removerCargo(perfil, id) {
    exigir(perfil, "gerenciar_cargos");
    const cargo = await repositorio.cargo(String(id ?? ""));
    if (!cargo) throw new ErroDeConta("Cargo não encontrado.");
    if (cargo.sistema)
      throw new ErroDeConta(
        "Os cargos iniciais não podem ser apagados; edite-os.",
      );
    if (!podeGerenciarCargo(perfil, cargo))
      throw new ErroDeConta(
        "Você só pode apagar cargos abaixo do seu.",
        "hierarquia",
      );
    const afetados = (await repositorio.contasDoCargo(cargo.id)).map(
      (linha) => linha.conta_id,
    );
    await repositorio.removerVinculosDoCargo(cargo.id);
    await repositorio.removerCargo(cargo.id);
    invalidarPerfis();
    return { id: cargo.id, afetados };
  }

  async function reordenarCargos(perfil, ids) {
    exigir(perfil, "gerenciar_cargos");
    if (!Array.isArray(ids) || ids.length === 0)
      throw new ErroDeConta("Ordem inválida.");
    const lista = [...new Set(ids.map(String))];
    const cargos = await repositorio.listarCargos();
    const porId = new Map(cargos.map((cargo) => [cargo.id, cargo]));
    for (const id of lista) {
      const cargo = porId.get(id);
      if (!cargo) throw new ErroDeConta("Cargo não encontrado.");
      if (!podeGerenciarCargo(perfil, cargo))
        throw new ErroDeConta(
          "Você só pode reordenar cargos abaixo do seu.",
          "hierarquia",
        );
    }
    const base = perfil.dono
      ? 900
      : Math.max(1, posicaoDoPerfil(perfil) - 1);
    const posicoes = lista.map((id, indice) => ({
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
  function membroPublico(conta, cargos = []) {
    return {
      contaId: conta.id,
      usuario: conta.usuario,
      exibicao: exibicaoDe(conta),
      email: conta.email ?? null,
      dono: Boolean(conta.dono_em),
      cargos: cargos
        .map(cargoPublico)
        .filter(Boolean)
        .sort((a, b) => b.posicao - a.posicao),
    };
  }

  async function membroDe(contaId) {
    const conta = await repositorio.porId(contaId);
    if (!conta) return null;
    const cargos = await repositorio.cargosDaConta(conta.id);
    return membroPublico(conta, cargos);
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
    const cargoPorId = new Map(cargos.map((cargo) => [cargo.id, cargo]));
    const porConta = new Map();
    for (const vinculo of vinculos) {
      const cargo = cargoPorId.get(vinculo.cargo_id);
      if (!cargo) continue;
      const lista = porConta.get(vinculo.conta_id) ?? [];
      lista.push(cargo);
      porConta.set(vinculo.conta_id, lista);
    }
    const membros = contas.map((conta) =>
      membroPublico(conta, porConta.get(conta.id) ?? []),
    );
    const posicaoDoMembro = (membro) =>
      membro.dono
        ? Infinity
        : Math.max(0, ...membro.cargos.map((cargo) => cargo.posicao));
    return membros.sort(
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
    const cargoPorId = new Map(cargos.map((cargo) => [cargo.id, cargo]));
    const porConta = new Map();
    for (const vinculo of vinculos) {
      const cargo = cargoPublico(cargoPorId.get(vinculo.cargo_id));
      if (!cargo) continue;
      porConta.set(vinculo.conta_id, [
        ...(porConta.get(vinculo.conta_id) ?? []),
        cargo,
      ]);
    }
    return contas
      .map((conta) => {
        const meus = (porConta.get(conta.id) ?? []).sort(
          (a, b) => Number(b.posicao) - Number(a.posicao),
        );
        const dono = Boolean(conta.dono_em);
        const perfil = {
          id: conta.id,
          usuario: conta.usuario,
          exibicao: exibicaoDe(conta),
          email: null,
          dono,
          convidado: false,
          cargos: meus,
          permissoes: dono
            ? [...CHAVES_DE_PERMISSAO]
            : expandirPermissoes(meus.flatMap((cargo) => cargo.permissoes)),
          tv: Number(conta.tv) || 0,
        };
        guardarPerfil(perfil);
        return {
          contaId: conta.id,
          usuario: conta.usuario,
          exibicao: perfil.exibicao,
          dono,
          cargo: cargoPrincipal(perfil),
          perfil,
        };
      })
      .sort((a, b) => a.usuario.localeCompare(b.usuario, "pt-BR"));
  }

  async function membrosPublicos() {
    const contas = await repositorio.listarContas();
    return contas
      .map((conta) => ({
        contaId: conta.id,
        usuario: conta.usuario,
        exibicao: exibicaoDe(conta),
        dono: Boolean(conta.dono_em),
      }))
      .sort((a, b) => a.usuario.localeCompare(b.usuario, "pt-BR"));
  }

  async function atribuirCargo(perfil, contaId, cargoId) {
    exigir(perfil, "gerenciar_membros");
    const conta = await repositorio.porId(String(contaId ?? ""));
    if (!conta) throw new ErroDeConta("Membro não encontrado.");
    if (conta.dono_em)
      throw new ErroDeConta("O Dono não recebe cargos.", "hierarquia");
    const cargo = await repositorio.cargo(String(cargoId ?? ""));
    if (!cargo) throw new ErroDeConta("Cargo não encontrado.");
    if (!podeGerenciarCargo(perfil, cargo))
      throw new ErroDeConta(
        "Você só pode dar cargos abaixo do seu.",
        "hierarquia",
      );
    const cargosDoAlvo = await repositorio.cargosDaConta(conta.id);
    const posicaoAlvo = Math.max(
      0,
      ...cargosDoAlvo.map((cargoDoAlvo) => Number(cargoDoAlvo.posicao)),
    );
    if (!perfil.dono && posicaoAlvo >= posicaoDoPerfil(perfil))
      throw new ErroDeConta(
        "Você não pode gerenciar alguém no seu nível ou acima.",
        "hierarquia",
      );
    await repositorio.vincular(conta.id, cargo.id, agora());
    invalidarPerfis();
    return membroDe(conta.id);
  }

  async function retirarCargo(perfil, contaId, cargoId) {
    exigir(perfil, "gerenciar_membros");
    const conta = await repositorio.porId(String(contaId ?? ""));
    if (!conta) throw new ErroDeConta("Membro não encontrado.");
    if (conta.dono_em)
      throw new ErroDeConta("O Dono não perde cargos.", "hierarquia");
    const cargo = await repositorio.cargo(String(cargoId ?? ""));
    if (!cargo) throw new ErroDeConta("Cargo não encontrado.");
    if (!podeGerenciarCargo(perfil, cargo))
      throw new ErroDeConta(
        "Você só pode tirar cargos abaixo do seu.",
        "hierarquia",
      );
    const cargosDoAlvo = await repositorio.cargosDaConta(conta.id);
    const posicaoAlvo = Math.max(
      0,
      ...cargosDoAlvo.map((cargoDoAlvo) => Number(cargoDoAlvo.posicao)),
    );
    if (!perfil.dono && posicaoAlvo >= posicaoDoPerfil(perfil))
      throw new ErroDeConta(
        "Você não pode gerenciar alguém no seu nível ou acima.",
        "hierarquia",
      );
    await repositorio.desvincular(conta.id, cargo.id);
    invalidarPerfis();
    return membroDe(conta.id);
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

