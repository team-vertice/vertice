// Bot commands in composer: discover the `!cmd` part in typing,
// filter what the channel bots announce and exchange it for the chosen command.
// Pure functions — the component only draws, and the test does not need DOM.
import type { BotComComandos } from "@/types/signaling";

export interface ComandoEmCurso {
  /**
 * Where the prefix begins, in the text.
 */
  inicio: number;
  /**
 * What has already been typed after the prefix (empty right after it).
 */
  termo: string;
  /**
 * The prefix that opened the command (`!`).
 */
  prefixo: string;
}

// Command name is short: besides, it's not a command, it's text.
const TERMO_MAXIMO = 24;

/**
 * The command in typing, or `null`. It only applies **at the beginning of the message** — that's there
 * that the bot reads the command — and only with one of the channel prefixes. A `!` in the middle of
 * "hi! how are you" doesn't open anything.
 */
export function comandoEmCurso(
  texto: string,
  caret: number,
  prefixos: readonly string[],
): ComandoEmCurso | null {
  const ate = Math.max(0, Math.min(caret, texto.length));
  const antes = texto.slice(0, ate);
  const primeiro = antes.search(/\s/);
  if (primeiro >= 0) return null; // already past the first token
  // Longest prefix first: if the channel uses `!!`, it is not `!` + `!cmd`.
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
  /**
 * Unique key in the list (`bot:comando`).
 */
  chave: string;
  /**
 * The bot channel prefix — this is what goes before the name.
 */
  prefixo: string;
  nome: string;
  descricao?: string;
  /**
 * Bot that answers; appears next to the list.
 */
  bot: string;
}

/**
 * Which matches the term, in the order in which the bots came. An empty term shows
 * everything: it's `!` alone, when you still don't know what to ask for.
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
 * Swap what was typed with the chosen command. The space at the end already leaves the
 * cursor ready for arguments — and doesn't duplicate what was already there.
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
