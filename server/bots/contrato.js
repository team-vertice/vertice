// Regras puras dos bots: o que é um canal permitido, quais intents existem, como
// um bot vira perfil e como um token é gerado/guardado. Sem banco e sem HTTP —
// é o que os testes de regra exercitam.
import { createHash, randomBytes } from "node:crypto";

/** Versão do contrato e do gateway (o SDK confere as duas na descoberta). */
export const CONTRATO = "2026-10";
export const GATEWAY_VERSAO = 1;

export const INTENTS = ["MESSAGES", "MEMBERS", "ROOMS", "PRESENCE"];
export const INTENTS_PADRAO = ["MESSAGES", "ROOMS"];

export const PREFIXO_MAXIMO = 4;
export const COMANDOS_MAXIMOS = 25;
export const DESCRICAO_MAXIMA = 80;
export const CANAIS_MAXIMOS = 20;
/** Curinga de canal: libera todos os canais daquele tipo (inclusive os novos). */
export const CURINGA = "*";
export const NOME_MAXIMO = 40;
export const EXIBICAO_MAXIMA = 20;
export const USUARIO_MAXIMO = 20;

/** Limites que aparecem no `GET /api/bots/gateway` e são aplicados no servidor. */
export const LIMITES = {
  mensagensPorMinuto: 30,
  identifyPorMinuto: 1,
  sessaoSegundos: 900,
};

// O mesmo formato que o servidor usa para código de sala: 3 a 8 maiúsculas,
// números, hífen ou sublinhado.
const CODIGO = /^[A-Z0-9_-]{3,8}$/;
const USUARIO = /^[a-z0-9_.-]{3,20}$/;

/** Código de sala normalizado, ou `null` se não serve. */
export function limparCodigo(bruto) {
  const codigo = String(bruto ?? "").trim().toUpperCase();
  return CODIGO.test(codigo) ? codigo : null;
}

/** "Música" → "musica"; acentos e espaços viram o que o `@` aceita. */
export function usuarioDe(bruto) {
  const base = String(bruto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, "")
    .slice(0, USUARIO_MAXIMO);
  return USUARIO.test(base) ? base : null;
}

const textoLimpo = (bruto, max) =>
  String(bruto ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);

export const limparNome = (bruto) => textoLimpo(bruto, NOME_MAXIMO);
export const limparExibicao = (bruto) => textoLimpo(bruto, EXIBICAO_MAXIMA);

/**
 * Prefixo de comando. `""`/`null` desliga o filtro (o bot recebe tudo o que
 * pode ouvir); qualquer outra coisa é o começo da mensagem, sem espaço.
 */
export function limparPrefixo(bruto) {
  const prefixo = String(bruto ?? "")
    .replace(/\s+/g, "")
    .slice(0, PREFIXO_MAXIMO);
  return prefixo || null;
}

/** `*` ou um código de sala válido. */
const codigoOuCuringa = (bruto) => {
  const texto = String(bruto ?? "").trim();
  return texto === CURINGA ? CURINGA : limparCodigo(texto);
};

/**
 * Um canal de texto da configuração: escutar, falar e prefixo próprios.
 * `code: "*"` é o curinga: vale para todo canal de texto, inclusive os que
 * ainda não existem.
 */
export function canalDeTexto(bruto) {
  const code = codigoOuCuringa(bruto?.code);
  if (!code) return null;
  return {
    code,
    escutar: bruto?.escutar !== false,
    falar: bruto?.falar !== false,
    prefixo: limparPrefixo(bruto?.prefixo),
  };
}

export function canaisDeTexto(bruto) {
  const vistos = new Set();
  const canais = [];
  for (const item of Array.isArray(bruto) ? bruto : []) {
    const canal = canalDeTexto(typeof item === "string" ? { code: item } : item);
    if (!canal || vistos.has(canal.code)) continue;
    vistos.add(canal.code);
    canais.push(canal);
    if (canais.length >= CANAIS_MAXIMOS) break;
  }
  return canais;
}

/** Canais de voz permitidos: só o código (ou o curinga `*`), sem escutar/falar. */
export function canaisDeVoz(bruto) {
  const vistos = new Set();
  const canais = [];
  for (const item of Array.isArray(bruto) ? bruto : []) {
    const brutoCode = typeof item === "string" ? item : item?.code;
    const code =
      String(brutoCode ?? "").trim() === CURINGA
        ? CURINGA
        : limparCodigo(brutoCode);
    if (!code || vistos.has(code)) continue;
    vistos.add(code);
    canais.push(code);
    if (canais.length >= CANAIS_MAXIMOS) break;
  }
  return canais;
}

export function limparIntents(bruto) {
  const pedidos = Array.isArray(bruto) ? bruto : [];
  const limpos = INTENTS.filter((intent) => pedidos.includes(intent));
  return limpos.length ? limpos : [...INTENTS_PADRAO];
}

/**
 * O canal de texto que vale para esta sala: o explícito vence o curinga. É o
 * que carrega `escutar`, `falar` e o prefixo do canal.
 */
export function canalDoBot(bot, code) {
  const alvo = limparCodigo(code);
  if (!alvo) return null;
  const lista = bot?.canaisTexto ?? [];
  return (
    lista.find((canal) => canal.code === alvo) ??
    lista.find((canal) => canal.code === CURINGA) ??
    null
  );
}

/** O canal de texto do bot, quando está liberado para ouvir. */
export function canalParaOuvir(bot, code) {
  const canal = canalDoBot(bot, code);
  return canal?.escutar ? canal : null;
}

export function canalParaFalar(bot, code) {
  const canal = canalDoBot(bot, code);
  return canal?.falar ? canal : null;
}

/** O bot liberou **todos** os canais de texto? */
export const temCuringaDeTexto = (bot) =>
  (bot?.canaisTexto ?? []).some((canal) => canal.code === CURINGA);

/** O bot liberou **todos** os canais de voz? */
export const temCuringaDeVoz = (bot) =>
  (bot?.canaisVoz ?? []).includes(CURINGA);

export const podeEntrarNaVoz = (bot, code) => {
  const alvo = limparCodigo(code);
  if (!alvo) return false;
  const lista = bot?.canaisVoz ?? [];
  return lista.includes(alvo) || lista.includes(CURINGA);
};

export const temIntent = (bot, intent) => (bot?.intents ?? []).includes(intent);

/**
 * `@nome` como palavra inteira, sem diferenciar caixa — a mesma regra do
 * cliente e do aviso de menção das pessoas (`mencionaNoTexto` no server.js).
 * O bot tem dois nomes possíveis: o login (`@musica`) e o de exibição
 * (`@Música`).
 */
export function mencionaNome(texto, nome) {
  if (!texto || !nome) return false;
  // Sem acento dos dois lados: `@Música` acha `musica`, e vice-versa.
  const alvo = semAcento(nome).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\w@])@${alvo}(?![\\w.-])`, "i").test(semAcento(texto));
}

const semAcento = (valor) =>
  String(valor)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/**
 * Comandos que o bot anuncia para o autocompletar do cliente. Só o rótulo: quem
 * executa é o programa do bot, aqui isso é publicidade.
 */
export function limparComandos(bruto) {
  const vistos = new Set();
  const comandos = [];
  for (const item of Array.isArray(bruto) ? bruto : []) {
    const nome = String(item?.nome ?? "")
      .trim()
      .toLowerCase()
      .replace(/^[!/]/, "");
    if (!/^[a-z0-9_-]{1,24}$/.test(nome) || vistos.has(nome)) continue;
    vistos.add(nome);
    const descricao = textoLimpo(item?.descricao ?? "", DESCRICAO_MAXIMA);
    comandos.push(descricao ? { nome, descricao } : { nome });
    if (comandos.length >= COMANDOS_MAXIMOS) break;
  }
  return comandos;
}

/** O bot foi chamado pelo `@` (login ou exibição)? */
export function mencionaOBot(bot, texto) {
  if (!bot || !texto) return false;
  return (
    mencionaNome(texto, bot.usuario) ||
      mencionaNome(texto, bot.exibicao || bot.usuario)
  );
}

/**
 * O perfil que o resto do servidor usa: é o mesmo formato de `socket.conta`,
 * então `podeNaSala`, `podeVerSala` e as exceções `conta:<id>` funcionam sem
 * nenhum caso especial. Bot nunca é Dono nem tem cargos.
 */
export function perfilDoBot(bot) {
  if (!bot) return null;
  return {
    id: bot.id,
    usuario: bot.usuario,
    exibicao: bot.exibicao || bot.usuario,
    email: null,
    dono: false,
    convidado: false,
    bot: true,
    cargos: [],
    permissoes: [],
    tv: Number(bot.tv) || 0,
  };
}

/** Nome que aparece para as pessoas: "Música", nunca o slug. */
export const nomeVisivel = (bot) => bot?.exibicao || bot?.usuario || "bot";

/** Token novo, opaco: só o hash vai para o banco. */
export function tokenNovo() {
  return `vtb_${randomBytes(32).toString("base64url")}`;
}

/** Segredo do webhook (`vtw_…`): também só o hash fica guardado. */
export function segredoDeWebhook() {
  return `vtw_${randomBytes(32).toString("base64url")}`;
}

export const hashDeToken = (token) =>
  createHash("sha256").update(String(token ?? "")).digest("hex");

/** O que sai pela API: sem hash e sem segredo de webhook. */
export function botPublico(bot) {
  if (!bot) return null;
  return {
    id: bot.id,
    nome: bot.nome,
    exibicao: bot.exibicao,
    usuario: bot.usuario,
    intents: [...(bot.intents ?? [])],
    canaisTexto: (bot.canaisTexto ?? []).map((canal) => ({ ...canal })),
    canaisVoz: [...(bot.canaisVoz ?? [])],
    prefixo: bot.prefixo ?? null,
    webhookUrl: bot.webhookUrl ?? null,
    // O segredo em si nunca sai daqui depois de criado; isto é só "existe".
    webhook: Boolean(bot.webhookSegredoHash),
    criadoEm: bot.criadoEm ?? null,
    atualizadoEm: bot.atualizadoEm ?? null,
    ultimoUsoEm: bot.ultimoUsoEm ?? null,
    desativadoEm: bot.desativadoEm ?? null,
  };
}

/**
 * Filtro de entrega: com prefixo configurado no canal, o bot só recebe o que
 * começa por ele. Sem prefixo, recebe tudo o que pode ouvir.
 */
export function passaPeloPrefixo(canal, texto) {
  const prefixo = canal?.prefixo;
  if (!prefixo) return true;
  return String(texto ?? "").trimStart().startsWith(prefixo);
}
