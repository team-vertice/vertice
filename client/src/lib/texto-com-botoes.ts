/**
 * O texto de um item de botão tem botões dentro: cada `[chave]` que existe em
 * `actions` vira um botão, e o resto é texto. Parser puro (e testado) porque o
 * componente só desenha o que sai daqui — nada de HTML vindo do bot.
 */
import type { AcaoDeBotao } from "@/types/domain";

export type ParteDoTexto =
  | { tipo: "texto"; valor: string }
  | { tipo: "botao"; chave: string; acao: AcaoDeBotao; indice: number };

/** Teto de botões por texto (o servidor recusa acima disso). */
export const MARCAS_MAXIMAS = 3;

/**
 * A mesma normalização do servidor: `[Abrir Música]` e a chave `abrir musica`
 * são a mesma coisa (sem caixa, sem espaço sobrando).
 */
export const normalizarChave = (bruto: unknown): string =>
  String(bruto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/**
 * Quebra o texto em pedaços, na ordem em que aparecem.
 *
 * Chave sem ação correspondente continua **texto** (inclusive os colchetes): o
 * bot vê o que mandou e nada some da tela sem explicação.
 *
 * @param texto Texto anunciado pelo bot.
 * @param actions Chave → ação, do item.
 * @param maximo Quantos `[chave]` viram botão.
 */
export function partesDoTexto(
  texto: unknown,
  actions: Record<string, AcaoDeBotao> = {},
  maximo = MARCAS_MAXIMAS,
): ParteDoTexto[] {
  const bruto = String(texto ?? "");
  if (!bruto) return [];
  // A tabela vem do servidor já normalizada; normalizar de novo é barato e
  // aceita qualquer origem (um bot que monte `actions` na mão, por exemplo).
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

/** Quantos botões o texto tem de verdade (chave com ação, dentro do teto). */
export const contarBotoesDoTexto = (
  texto: unknown,
  actions: Record<string, AcaoDeBotao> = {},
): number => partesDoTexto(texto, actions).filter((parte) => parte.tipo === "botao").length;
