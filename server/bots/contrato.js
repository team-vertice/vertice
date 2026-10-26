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
export const BOTOES_MAXIMOS = 6;
export const ACOES_DO_TEXTO_MAXIMAS = 6;
/** `[abrir]` no texto do botão de texto: cada um vira um botão inline. */
export const MARCAS_MAXIMAS = 3;
export const TEXTO_DO_BOTAO_MAXIMO = 5000;
export const ROTULO_DE_BOTAO_MAXIMO = 24;
export const SVG_MAXIMO = 2048;
export const ESTILOS_MAXIMOS = 240;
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

/**
 * Texto longo, como o do popup do bot: as quebras de linha fazem parte do
 * conteúdo, então elas ficam (o resto do controle sai), e no máximo duas
 * seguidas — três linhas em branco ninguém quis.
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

/** Propriedades de estilo que um botão de bot pode trazer (as que fazem sentido). */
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

/** `border-radius` (CSS) e `borderRadius` (objeto) são a mesma chave. */
const camelizar = (chave) => chave.replace(/-([a-z])/g, (_, letra) => letra.toUpperCase());

/** Valor de estilo aceitável: sem `url()`, sem `expression`, sem `javascript:`. */
const valorDeEstilo = (bruto) => {
  const valor = textoLimpo(bruto, 60);
  if (!valor) return null;
  if (/url\s*\(|expression|javascript:|@import|[<>]/i.test(valor)) return null;
  if (!/^[#a-zA-Z0-9 .,%()\-_/]+$/.test(valor)) return null;
  return valor;
};

/**
 * Estilos de um botão: `{ background: "#111" }` ou `"background:#111;color:#fff"`.
 * A string é quebrada em pares e passa pela mesma allowlist — o cliente monta o
 * objeto final, então nada de CSS cru chegando ao DOM.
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

/** SVG de ícone: string curta e sem script/evento/href externo. */
const iconeValido = (bruto) => {
  const svg = String(bruto ?? "").trim();
  if (!svg.startsWith("<svg") || svg.length > SVG_MAXIMO) return null;
  if (/<script|<foreignObject|<iframe|on[a-z]+\s*=|href\s*=\s*["']?(?!#)|xlink:href\s*=\s*["']?(?!#)/i.test(svg))
    return null;
  return svg;
};

/** Chave de uma marca no texto (`[abrir]`): o que a tabela `actions` indexa. */
/**
 * Chave de marca normalizada: sem caixa, sem acento e sem espaço sobrando. Quem
 * escreve o texto e quem monta `actions` não precisam combinar nada disso —
 * `[Abrir Música]`, `[abrir musica]` e `[ ABRIR MÚSICA ]` são a mesma chave.
 */
const normalizarChave = (bruto) =>
  String(bruto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/** Chave aceitável: letras (com acento), números, espaço, `_`, `.` e `-`. */
const CHAVE_DA_MARCA = /^[\p{L}\p{N} _.-]{1,24}$/u;

/** Uma ação de botão: o que o clique dispara e como ele se desenha. */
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
  // No popup a ação precisa mostrar alguma coisa: ícone, rótulo, ou os dois.
  if (!icone && !rotulo) return null;
  const acao = { action };
  if (icone) acao.Icone = icone;
  if (rotulo) acao.actionText = rotulo;
  const estilos = limparEstilosDeBotao(bruto?.styles ?? bruto?.estilos);
  if (estilos) acao.styles = estilos;
  return acao;
}

/** Tabela `actions` do item de texto: chave curta → ação. */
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

/** Chaves do texto que realmente têm ação (na ordem em que aparecem). */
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
 * Botões que o bot põe no próprio card. Dois tipos, no mesmo array:
 *
 * - **ícone**: `{ action, Icone, actionText?, styles? }` — clique dispara a
 *   `action` direto;
 * - **texto**: `{ texto: "texto [chave] mais texto", actions: { chave: { action,
 *   Icone?, actionText?, styles? } } }` — o card mostra o texto e o popup o
 *   repete com cada `[chave]` **substituído pelo botão** daquela chave.
 *
 * A `action` é única no bot inteiro (é por ela que o clique identifica o botão),
 * então ação repetida — no topo ou dentro de `actions` — é descartada. Item que
 * não sobrou nada para desenhar também sai; e texto com mais marcas válidas do
 * que o teto é recusado inteiro (melhor o bot saber do que sumir metade).
 */
export function limparBotoes(bruto) {
  const usadas = new Set();
  const botoes = [];
  for (const item of Array.isArray(bruto) ? bruto : []) {
    if (botoes.length >= BOTOES_MAXIMOS) break;

    const texto = textoLongoLimpo(item?.texto ?? item?.text ?? "", TEXTO_DO_BOTAO_MAXIMO);
    if (texto) {
      const tabela = limparAcoesDoTexto(item?.actions ?? item?.acoes);
      // Ação repetida **não** é problema aqui: o clique identifica a ação, e
      // duas chaves com a mesma ação fazem a mesma coisa. Descartar em silêncio
      // é o que deixava um botão do texto virando texto sem explicação.
      const chaves = chavesDoTexto(texto, tabela);
      if (!chaves.length || chaves.length > MARCAS_MAXIMAS) continue;
      const actions = {};
      for (const chave of chaves) actions[chave] = tabela[chave];
      // `Icone`/`label` trocam o que aparece **no card** (o texto continua sendo
      // o do popup): só ícone, só rótulo, ou os dois.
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

    // Item de ícone: precisa do ícone (é ele que aparece no card).
    const acao = limparAcaoDeBotao(item);
    if (!acao?.Icone || usadas.has(acao.action)) continue;
    usadas.add(acao.action);
    botoes.push(acao);
  }
  return botoes;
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
