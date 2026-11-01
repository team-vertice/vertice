// Bot commands in composer: discover the `!cmd` part in typing,
// filter what the channel bots announce and exchange it for the chosen command.
// Pure functions — the component only draws, and the test does not need DOM.
import type { BotWithCommands } from "@/types/signaling-internal";

export interface CommandInProgress {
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
  prefix: string;
}

// Command name is short: besides, it's not a command, it's text.
const TERMO_MAXIMO = 24;

/**
 * The command in typing, or `null`. It only applies **at the beginning of the message** — that's there
 * that the bot reads the command — and only with one of the channel prefixes. A `!` in the middle of
 * "hi! how are you" doesn't open anything.
 */
export function comandoEmCurso(
  text: string,
  caret: number,
  prefixes: readonly string[],
): CommandInProgress | null {
  const until = Math.max(0, Math.min(caret, text.length));
  const before = text.slice(0, until);
  const first = before.search(/\s/);
  if (first >= 0) return null; // already past the first token
  // Longest prefix first: if the channel uses `!!`, it is not `!` + `!cmd`.
  const ordered = [...prefixes].filter(Boolean).sort((a, b) => b.length - a.length);
  for (const prefix of ordered) {
    if (!before.startsWith(prefix)) continue;
    const term = before.slice(prefix.length);
    if (/\s/.test(term) || term.length > TERMO_MAXIMO) return null;
    return { inicio: 0, termo: term, prefix };
  }
  return null;
}

const semAcento = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export interface CommandSuggestion {
  /**
 * Unique key in the list (`bot:comando`).
 */
  chave: string;
  /**
 * The bot channel prefix — this is what goes before the name.
 */
  prefix: string;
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
  bots: BotWithCommands[],
  emCurso: CommandInProgress,
  limite = 8,
): CommandSuggestion[] {
  const busca = semAcento(emCurso.termo.trim());
  const sugestoes: CommandSuggestion[] = [];
  for (const bot of bots) {
    const prefix = bot.prefix ?? bot.prefixo;
    if (!prefix) continue;
    const nomeDoBot = bot.exibicao ?? bot.usuario;
    for (const comando of bot.comandos) {
      if (busca && !semAcento(comando.nome).startsWith(busca)) continue;
      sugestoes.push({
        chave: `${bot.id}:${comando.nome}`,
        prefix,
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
  text: string,
  emCurso: CommandInProgress,
  sugestao: CommandSuggestion,
): { texto: string; caret: number } {
  const after = text.slice(emCurso.prefix.length + emCurso.termo.length);
  const space = after.startsWith(" ") ? "" : " ";
  const inserted = `${sugestao.prefix}${sugestao.nome}${space}`;
  return { texto: `${inserted}${after}`, caret: inserted.length };
}
