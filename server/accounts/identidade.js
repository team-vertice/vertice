// Display name (the "nick") and the deadline for changing the username. Module pure: doesn't
// know database, WebSocket or HTTP — that's what rule tests exercise without climbing
// anything.
//
// The background rule: `usuario` is the login (lowercase, no space, used for sign in) and
// `exibicao` is the name that others see — in chat, in the list of who see the channel and
// mentions `@`. Both are unique, each in their own space, so that a `@nome` never points to
// two people.

export const EXIBICAO_MINIMA = 2;
export const EXIBICAO_MAXIMA = 20;
export const DIAS_PADRAO_PARA_TROCAR_USUARIO = 30;

const UM_DIA = 86_400_000;
// Letters (with accent), numbers, space, period, hyphen and underscore. No emoji: it breaks
// `@` autocomplete and name clipping in chat.
const PERMITIDO = /^[\p{L}\p{N}][\p{L}\p{N} ._-]*[\p{L}\p{N}]$/u;

/**
 * Leaves the name ready to save — no controls, no duplicate space — or
 * returns `null` if it doesn't fit. `null` instead of exception for this module
 * not depend on `ErroDeConta` (who lives in the service).
 */
export function limparExibicao(bruto) {
  const text = String(bruto ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, EXIBICAO_MAXIMA);
  if (text.length < EXIBICAO_MINIMA) return null;
  if (!PERMITIDO.test(text)) return null;
  return text;
}

/**
 * Comparison key: `Marina` and `marina` are the same name.
 */
export const chaveDeExibicao = (text) => String(text ?? "").toLowerCase();

/**
 * What the client shows: the nickname when it exists, otherwise the login.
 */
export const exibicaoDe = (account) =>
  String(account?.exibicao ?? "").trim() || String(account?.usuario ?? "");

/**
 * When the username can be changed again. `null` = can now.
 * The countdown starts with the last exchange: those who have never exchanged can choose
 * the
 * name
 * once, without waiting — making mistakes when registering does not become a
 * 30-day sentence.
 */
export function proximaTrocaDeUsuario(
  account,
  { dias = DIAS_PADRAO_PARA_TROCAR_USUARIO, agora = Date.now() } = {},
) {
  if (!account || dias <= 0) return null;
  const base = Number(account.usuario_trocado_em ?? 0) || 0;
  if (!base) return null;
  const proxima = base + dias * UM_DIA;
  return proxima > agora ? proxima : null;
}

/**
 * Days (rounded up) until the next exchange; 0 when you can.
 */
export function diasAte(proximaEm, agora = Date.now()) {
  if (!proximaEm) return 0;
  return Math.max(0, Math.ceil((proximaEm - agora) / UM_DIA));
}
