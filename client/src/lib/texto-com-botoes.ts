/**
 * The text of a button item has buttons inside: each `[chave]` that exists in
 * `actions` becomes a button, and the rest is text. Pure (and tested) parser because the
 * component only draws what comes out of here — no HTML coming from the bot.
 */
import type { AcaoDeBotao } from "@/types/domain";

export type ParteDoTexto =
  | { tipo: "texto"; valor: string }
  | { tipo: "botao"; chave: string; acao: AcaoDeBotao; indice: number };

/**
 * Ceiling of buttons by text (the server refuses above this).
 */
export const MARCAS_MAXIMAS = 3;

/**
 * The same server normalization: `[Abrir Música]` and the key `abrir musica`
 * they are the same thing (no box, no space left).
 */
export const normalizarChave = (bruto: unknown): string =>
  String(bruto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/**
 * Breaks the text into pieces, in the order they appear.
 *
 * Key without corresponding action continues **text** (including brackets): o
 * bot sees what it sent and nothing disappears from the screen without explanation.
 *
 * @param text Text announced by the bot.
 * @param actions Key → action, of the item.
 * @param maximum How many `[chave]` become buttons.
 */
export function partesDoTexto(
  texto: unknown,
  actions: Record<string, AcaoDeBotao> = {},
  maximo = MARCAS_MAXIMAS,
): ParteDoTexto[] {
  const bruto = String(texto ?? "");
  if (!bruto) return [];
  // The table comes from the server already normalized; normalizing again is cheap and
  // accepts any origin (a bot that assembles `actions` in the hand, for example).
  const tabela = new Map<string, AcaoDeBotao>();
  for (const [chave, acao] of Object.entries(actions)) {
    const normalizada = normalizarChave(chave);
    if (!tabela.has(normalizada)) tabela.set(normalizada, acao);
  }

  const partes: ParteDoTexto[] = [];
  const marca = /\[([^\]\n]{1,32})\]/g;
  let ultimo = 0;
  let botoes = 0;
  for (const achado of bruto.matchAll(marca)) {
    const chave = normalizarChave(achado[1]);
    const inicio = achado.index ?? 0;
    const antes = bruto.slice(ultimo, inicio);
    if (antes) partes.push({ tipo: "texto", valor: antes });
    const acao = tabela.get(chave);
    if (!acao || botoes >= maximo) {
      partes.push({ tipo: "texto", valor: achado[0] });
    } else {
      partes.push({ tipo: "botao", chave, acao, indice: botoes });
      botoes += 1;
    }
    ultimo = inicio + achado[0].length;
  }
  const resto = bruto.slice(ultimo);
  if (resto) partes.push({ tipo: "texto", valor: resto });
  return partes;
}

/**
 * How many buttons the text actually has (key with action, inside the ceiling).
 */
export const contarBotoesDoTexto = (
  texto: unknown,
  actions: Record<string, AcaoDeBotao> = {},
): number => partesDoTexto(texto, actions).filter((parte) => parte.tipo === "botao").length;
