// Pure bot rules: what is a permitted channel, what intents exist, how
// a bot becomes a profile and how a token is generated/saved. No database and no HTTP —
// that's what rule tests exercise.
import { createHash, randomBytes } from "node:crypto";

/**
 * Contract and gateway version (SDK checks both on discovery).
 */
export const CONTRATO = "2026-10";
export const GATEWAY_VERSAO = 1;

export const INTENTS = ["MESSAGES", "MEMBERS", "ROOMS", "PRESENCE"];
export const INTENTS_PADRAO = ["MESSAGES", "ROOMS"];

export const PREFIXO_MAXIMO = 4;
export const COMANDOS_MAXIMOS = 25;
export const DESCRICAO_MAXIMA = 80;
export const CANAIS_MAXIMOS = 20;
export const BOTOES_MAXIMOS = 6;
export const ACOES_DO_TEXTO_MAXIMAS = 6;
/**
 * `[abrir]` in button text: each becomes an inline button.
 */
export const MARCAS_MAXIMAS = 3;
export const TEXTO_DO_BOTAO_MAXIMO = 5000;
export const ROTULO_DE_BOTAO_MAXIMO = 24;
export const SVG_MAXIMO = 2048;
export const ESTILOS_MAXIMOS = 240;
/**
 * Channel wildcard: releases all channels of that type (including new ones).
 */
export const CURINGA = "*";
export const NOME_MAXIMO = 40;
export const EXIBICAO_MAXIMA = 20;
export const USUARIO_MAXIMO = 20;

/**
 * Limits that appear in `GET /api/bots/gateway` and are applied on the server.
 */
export const LIMITES = {
  mensagensPorMinuto: 30,
  identifyPorMinuto: 1,
  sessaoSegundos: 900,
};

// The same format the server uses for room code: 3 to 8 capital letters,
// numbers, hyphen or underscore.
const CODIGO = /^[A-Z0-9_-]{3,8}$/;
const USUARIO = /^[a-z0-9_.-]{3,20}$/;

/**
 * Standard room code, or `null` if it doesn't work.
 */
export function limparCodigo(bruto) {
  const codigo = String(bruto ?? "").trim().toUpperCase();
  return CODIGO.test(codigo) ? codigo : null;
}

/**
 * "Music" → "music"; accents and spaces become what `@` accepts.
 */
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

/**
 * Long text, like the one in the bot popup: line breaks are part of the
 * content, then they stay (the rest of the control goes), and at most two
 * in a row — no one wanted three blank lines.
 */
const textoLongoLimpo = (bruto, max) =>
  String(bruto ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);

export const limparNome = (bruto) => textoLimpo(bruto, NOME_MAXIMO);
export const limparExibicao = (bruto) => textoLimpo(bruto, EXIBICAO_MAXIMA);

/**
 * Command prefix. `""`/`null` turns off the filter (the bot receives everything that
 * can hear); anything else is the beginning of the message, no space.
 */
export function limparPrefixo(bruto) {
  const prefixo = String(bruto ?? "")
    .replace(/\s+/g, "")
    .slice(0, PREFIXO_MAXIMO);
  return prefixo || null;
}

/**
 * `*` or a valid room code.
 */
const codigoOuCuringa = (bruto) => {
  const texto = String(bruto ?? "").trim();
  return texto === CURINGA ? CURINGA : limparCodigo(texto);
};

/**
 * A configuration text channel: own listening, speaking and prefix.
 * `code: "*"` is the wildcard: it applies to all text channels, including those that
 * do not yet exist.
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

/**
 * Allowed voice channels: only the code (or the wildcard `*`), without listening/speaking.
 */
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
 * The text channel that applies to this room: the explicit beats the wild card. It's the
 * which carries `escutar`, `falar` and the channel prefix.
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

/**
 * The bot's text channel, when it is allowed to listen.
 */
export function canalParaOuvir(bot, code) {
  const canal = canalDoBot(bot, code);
  return canal?.escutar ? canal : null;
}

export function canalParaFalar(bot, code) {
  const canal = canalDoBot(bot, code);
  return canal?.falar ? canal : null;
}

/**
 * Did the bot release **all** text channels?
 */
export const temCuringaDeTexto = (bot) =>
  (bot?.canaisTexto ?? []).some((canal) => canal.code === CURINGA);

/**
 * Did the bot release **all** voice channels?
 */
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
 * `@nome` as a whole word, without case differentiation — the same rule as
 * client and notice mentioning people (`mencionaNoTexto` in server.js).
 * The bot has two possible names: login (`@musica`) and display
 * (`@Música`).
 */
export function mencionaNome(texto, nome) {
  if (!texto || !nome) return false;
  // Without an accent on both sides: `@Música` finds `musica`, and vice versa.
  const alvo = semAcento(nome).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\w@])@${alvo}(?![\\w.-])`, "i").test(semAcento(texto));
}

const semAcento = (valor) =>
  String(valor)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/**
 * Commands that the bot announces for the customer's autocomplete. Just the label: who
 * executes is the bot program, here this is advertising.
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

/**
 * Style properties that a bot button can bring (the ones that make sense).
 */
export const ESTILOS_DE_BOTAO = [
  "background",
  "backgroundColor",
  "color",
  "border",
  "borderColor",
  "borderRadius",
  "fontSize",
  "fontWeight",
  "padding",
  "gap",
  "minWidth",
  "opacity",
];

/**
 * `border-radius` (CSS) and `borderRadius` (object) are the same key.
 */
const camelizar = (chave) => chave.replace(/-([a-z])/g, (_, letra) => letra.toUpperCase());

/**
 * Acceptable style value: no `url()`, no `expression`, no `javascript:`.
 */
const valorDeEstilo = (bruto) => {
  const valor = textoLimpo(bruto, 60);
  if (!valor) return null;
  if (/url\s*\(|expression|javascript:|@import|[<>]/i.test(valor)) return null;
  if (!/^[#a-zA-Z0-9 .,%()\-_/]+$/.test(valor)) return null;
  return valor;
};

/**
 * Styles for a button: `{ background: "#111" }` or `"background:#111;color:#fff"`.
 * The string is split into pairs and goes through the same allowlist — the client builds the
 * final object, so no raw CSS reaches the DOM.
 */
export function limparEstilosDeBotao(bruto) {
  const pares = [];
  if (typeof bruto === "string") {
    for (const pedaco of bruto.slice(0, ESTILOS_MAXIMOS).split(";")) {
      const corte = pedaco.indexOf(":");
      if (corte < 1) continue;
      const chave = camelizar(pedaco.slice(0, corte).trim());
      const valor = valorDeEstilo(pedaco.slice(corte + 1));
      if (valor && ESTILOS_DE_BOTAO.includes(chave)) pares.push([chave, valor]);
    }
    return pares.length ? Object.fromEntries(pares) : null;
  }
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return null;
  for (const [chave, cru] of Object.entries(bruto)) {
    if (!ESTILOS_DE_BOTAO.includes(chave)) continue;
    const valor = valorDeEstilo(cru);
    if (valor) pares.push([chave, valor]);
  }
  return pares.length ? Object.fromEntries(pares) : null;
}

/** Icon SVG: a short string without script/event/external href. */
const iconeValido = (bruto) => {
  const svg = String(bruto ?? "").trim();
  if (!svg.startsWith("<svg") || svg.length > SVG_MAXIMO) return null;
  if (/<script|<foreignObject|<iframe|on[a-z]+\s*=|href\s*=\s*["']?(?!#)|xlink:href\s*=\s*["']?(?!#)/i.test(svg))
    return null;
  return svg;
};

/** Key of a marker in the text (`[abrir]`): what the `actions` table indexes. */
/**
 * Normalized marker key: no case, no accents and no extra spaces. Whoever
 * writes the text and whoever builds `actions` do not need to agree on any of that —
 * `[Abrir Música]`, `[abrir musica]` and `[ ABRIR MÚSICA ]` are the same key.
 */
const normalizarChave = (bruto) =>
  String(bruto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/** Acceptable key: letters (with accents), numbers, space, `_`, `.` and `-`. */
const CHAVE_DA_MARCA = /^[\p{L}\p{N} _.-]{1,24}$/u;

/** A button action: what the click triggers and how it draws itself. */
function limparAcaoDeBotao(bruto) {
  const action = String(bruto?.action ?? "")
    .trim()
    .toLowerCase();
  if (!/^[a-z0-9_.-]{1,32}$/.test(action)) return null;
  const icone = iconeValido(bruto?.Icone ?? bruto?.icone ?? bruto?.icon);
  const rotulo = textoLimpo(
    bruto?.actionText ?? bruto?.rotulo ?? "",
    ROTULO_DE_BOTAO_MAXIMO,
  );
  // In the popup the action must show something: icon, label, or both.
  if (!icone && !rotulo) return null;
  const acao = { action };
  if (icone) acao.Icone = icone;
  if (rotulo) acao.actionText = rotulo;
  const estilos = limparEstilosDeBotao(bruto?.styles ?? bruto?.estilos);
  if (estilos) acao.styles = estilos;
  return acao;
}

/** `actions` table of the text item: short key → action. */
function limparAcoesDoTexto(bruto) {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return {};
  const tabela = {};
  let total = 0;
  for (const [bruta, cru] of Object.entries(bruto)) {
    if (total >= ACOES_DO_TEXTO_MAXIMAS) break;
    const chave = normalizarChave(bruta);
    if (!CHAVE_DA_MARCA.test(chave)) continue;
    const acao = limparAcaoDeBotao(cru);
    if (!acao) continue;
    tabela[chave] = acao;
    total += 1;
  }
  return tabela;
}

/** Keys in the text that actually have an action (in the order they appear). */
function chavesDoTexto(texto, tabela) {
  const chaves = [];
  for (const achado of String(texto ?? "").matchAll(/\[([^\]\n]{1,32})\]/g)) {
    const chave = normalizarChave(achado[1]);
    if (!tabela[chave] || chaves.includes(chave)) continue;
    chaves.push(chave);
  }
  return chaves;
}

/**
 * Buttons the bot puts on its own card. Two types, in the same array:
 *
 * - **icon**: `{ action, Icone, actionText?, styles? }` — the click triggers the
 *   `action` directly;
 * - **text**: `{ texto: "texto [chave] mais texto", actions: { chave: { action,
 *   Icone?, actionText?, styles? } } }` — the card shows the text and the popup
 *   repeats it with each `[chave]` **replaced by the button** for that key.
 *
 * `action` is unique across the whole bot (the click identifies the button by it),
 * so a repeated action — at the top level or inside `actions` — is discarded. An item
 * with nothing left to draw also goes; and text with more valid markers than
 * the cap is rejected entirely (better for the bot to know than to lose half).
 */
export function limparBotoes(bruto) {
  const usadas = new Set();
  const botoes = [];
  for (const item of Array.isArray(bruto) ? bruto : []) {
    if (botoes.length >= BOTOES_MAXIMOS) break;

    const texto = textoLongoLimpo(item?.texto ?? item?.text ?? "", TEXTO_DO_BOTAO_MAXIMO);
    if (texto) {
      const tabela = limparAcoesDoTexto(item?.actions ?? item?.acoes);
      // A repeated action **is not** a problem here: the click identifies the action, and
      // two keys with the same action do the same thing. Silently discarding
      // was what turned a text button into text without explanation.
      const chaves = chavesDoTexto(texto, tabela);
      if (!chaves.length || chaves.length > MARCAS_MAXIMAS) continue;
      const actions = {};
      for (const chave of chaves) actions[chave] = tabela[chave];
      // `Icone`/`label` change what appears **on the card** (the text remains
      // the popup's): icon only, label only, or both.
      const iconeDoCard = iconeValido(item?.Icone ?? item?.icone ?? item?.icon);
      const rotuloDoCard = textoLimpo(
        item?.label ?? item?.rotulo ?? "",
        ROTULO_DE_BOTAO_MAXIMO,
      );
      const itemDeTexto = { texto, actions };
      if (iconeDoCard) itemDeTexto.Icone = iconeDoCard;
      if (rotuloDoCard) itemDeTexto.label = rotuloDoCard;
      botoes.push(itemDeTexto);
      continue;
    }

    // Icon item: it needs the icon (that is what appears on the card).
    const acao = limparAcaoDeBotao(item);
    if (!acao?.Icone || usadas.has(acao.action)) continue;
    usadas.add(acao.action);
    botoes.push(acao);
  }
  return botoes;
}

/** Was the bot called with `@` (login or display name)? */
export function mencionaOBot(bot, texto) {
  if (!bot || !texto) return false;
  return (
    mencionaNome(texto, bot.usuario) ||
      mencionaNome(texto, bot.exibicao || bot.usuario)
  );
}

/**
 * The profile the rest of the server uses: it is the same format as `socket.conta`,
 * so `podeNaSala`, `podeVerSala` and the `conta:<id>` exceptions work without
 * any special case. A bot is never Owner and has no roles.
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

/** Name that appears to people: "Música", never the slug. */
export const nomeVisivel = (bot) => bot?.exibicao || bot?.usuario || "bot";

/** New opaque token: only the hash goes to the database. */
export function tokenNovo() {
  return `vtb_${randomBytes(32).toString("base64url")}`;
}

/** Webhook secret (`vtw_…`): only the hash is stored as well. */
export function segredoDeWebhook() {
  return `vtw_${randomBytes(32).toString("base64url")}`;
}

export const hashDeToken = (token) =>
  createHash("sha256").update(String(token ?? "")).digest("hex");

/** What comes out through the API: no hash and no webhook secret. */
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
    // The secret itself never leaves here after it is created; this is only "exists".
    webhook: Boolean(bot.webhookSegredoHash),
    criadoEm: bot.criadoEm ?? null,
    atualizadoEm: bot.atualizadoEm ?? null,
    ultimoUsoEm: bot.ultimoUsoEm ?? null,
    desativadoEm: bot.desativadoEm ?? null,
  };
}

/**
 * Delivery filter: with a prefix configured on the channel, the bot only receives what
 * starts with it. Without a prefix, it receives everything it can hear.
 */
export function passaPeloPrefixo(canal, texto) {
  const prefixo = canal?.prefixo;
  if (!prefixo) return true;
  return String(texto ?? "").trimStart().startsWith(prefixo);
}
