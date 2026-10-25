// Comandos de bot no compositor: descobrir o trecho `!cmd` em digitação,
// filtrar o que os bots do canal anunciam e trocar pelo comando escolhido.
// Funções puras — o componente só desenha, e o teste não precisa de DOM.
import type { BotComComandos } from "@/types/signaling";

export interface ComandoEmCurso {
  /** Onde o prefixo começa, no texto. */
  inicio: number;
  /** O que já foi digitado depois do prefixo (vazio logo depois dele). */
  termo: string;
  /** O prefixo que abriu o comando (`!`). */
  prefixo: string;
}

// Nome de comando é curto: além disso não é comando, é texto.
const TERMO_MAXIMO = 24;

/**
 * O comando em digitação, ou `null`. Só vale **no começo da mensagem** — é lá
 * que o bot lê o comando — e só com um dos prefixos do canal. Um `!` no meio de
 * "oi! tudo bem" não abre nada.
 */
export function comandoEmCurso(
  texto: string,
  caret: number,
  prefixos: readonly string[],
): ComandoEmCurso | null {
  const ate = Math.max(0, Math.min(caret, texto.length));
  const antes = texto.slice(0, ate);
  const primeiro = antes.search(/\s/);
  if (primeiro >= 0) return null; // já passou do primeiro token
  // O prefixo mais longo primeiro: se o canal usa `!!`, não é `!` + `!cmd`.
  const ordenados = [...prefixos].filter(Boolean).sort((a, b) => b.length - a.length);
  for (const prefixo of ordenados) {
    if (!antes.startsWith(prefixo)) continue;
    const termo = antes.slice(prefixo.length);
    if (/\s/.test(termo) || termo.length > TERMO_MAXIMO) return null;
    return { inicio: 0, termo, prefixo };
  }
  return null;
}

const semAcento = (valor: string) =>
  valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export interface ComandoSugerido {
  /** Chave única na lista (`bot:comando`). */
  chave: string;
  /** O prefixo do canal do bot — é o que entra antes do nome. */
  prefixo: string;
  nome: string;
  descricao?: string;
  /** Bot que atende; aparece ao lado na lista. */
  bot: string;
}

/**
 * O que casa com o termo, na ordem em que os bots vieram. Um termo vazio mostra
 * tudo: é o `!` sozinho, quando ainda não se sabe o que pedir.
 */
export function filtrarComandos(
  bots: BotComComandos[],
  emCurso: ComandoEmCurso,
  limite = 8,
): ComandoSugerido[] {
  const busca = semAcento(emCurso.termo.trim());
  const sugestoes: ComandoSugerido[] = [];
  for (const bot of bots) {
    const prefixo = bot.prefixo;
    if (!prefixo) continue;
    const nomeDoBot = bot.exibicao ?? bot.usuario;
    for (const comando of bot.comandos) {
      if (busca && !semAcento(comando.nome).startsWith(busca)) continue;
      sugestoes.push({
        chave: `${bot.id}:${comando.nome}`,
        prefixo,
        nome: comando.nome,
        ...(comando.descricao ? { descricao: comando.descricao } : {}),
        bot: nomeDoBot,
      });
      if (sugestoes.length >= limite) return sugestoes;
    }
  }
  return sugestoes;
}

/**
 * Troca o que foi digitado pelo comando escolhido. O espaço no fim já deixa o
 * cursor pronto para os argumentos — e não duplica o que já estava lá.
 */
export function aplicarComando(
  texto: string,
  emCurso: ComandoEmCurso,
  sugestao: ComandoSugerido,
): { texto: string; caret: number } {
  const depois = texto.slice(emCurso.prefixo.length + emCurso.termo.length);
  const espaco = depois.startsWith(" ") ? "" : " ";
  const inserido = `${sugestao.prefixo}${sugestao.nome}${espaco}`;
  return { texto: `${inserido}${depois}`, caret: inserido.length };
}
