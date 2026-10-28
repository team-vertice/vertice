// Nome de exibição (o "nick") e o prazo para trocar o nome de usuário. Módulo
// puro: não conhece banco, WebSocket nem HTTP — é o que os testes de regra
// exercitam sem subir nada.
//
// A regra de fundo: `usuario` é o login (minúsculo, sem espaço, usado para
// entrar) e `exibicao` é o nome que os outros veem — no chat, na lista de quem
// enxerga o canal e nas menções `@`. Os dois são únicos, cada um no seu espaço,
// para que um `@nome` nunca aponte para duas pessoas.

export const EXIBICAO_MINIMA = 2;
export const EXIBICAO_MAXIMA = 20;
export const DIAS_PADRAO_PARA_TROCAR_USUARIO = 30;

const UM_DIA = 86_400_000;
// Letras (com acento), números, espaço, ponto, hífen e sublinhado. Sem emoji:
// ele quebra o autocompletar de `@` e o recorte de nome no chat.
const PERMITIDO = /^[\p{L}\p{N}][\p{L}\p{N} ._-]*[\p{L}\p{N}]$/u;

/**
 * Deixa o nome pronto para guardar — sem controles, sem espaço duplicado — ou
 * devolve `null` se ele não serve. `null` em vez de exceção para este módulo
 * não depender de `ErroDeConta` (que mora no serviço).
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

/** Chave de comparação: `Marina` e `marina` são o mesmo nome. */
export const chaveDeExibicao = (text) => String(text ?? "").toLowerCase();

/** O que o cliente mostra: o nick quando existe, senão o login. */
export const exibicaoDe = (account) =>
  String(account?.exibicao ?? "").trim() || String(account?.usuario ?? "");

/**
 * Quando o nome de usuário poderá ser trocado de novo. `null` = pode agora.
 * A contagem começa na última troca: quem nunca trocou pode escolher o nome
 * uma vez, sem esperar — errar o próprio login no cadastro não vira uma
 * sentença de 30 dias.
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

/** Dias (arredondados para cima) até a próxima troca; 0 quando já pode. */
export function diasAte(proximaEm, agora = Date.now()) {
  if (!proximaEm) return 0;
  return Math.max(0, Math.ceil((proximaEm - agora) / UM_DIA));
}
