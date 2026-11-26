// Bot commands in composer: discover the `!cmd` part in typing,
// filter what the channel bots announce and exchange it for the chosen command.
// Pure functions — the component only draws, and the test does not need DOM.
import type { BotWithCommands } from "@/types/signaling-internal";

export interface CommandInProgress {
  /**
 * Where the prefix begins, in the text.
 */
  start: number;
  /**
 * What has already been typed after the prefix (empty right after it).
 */
  term: string;
  /**
 * The prefix that opened the command (`!`).
 */
  prefix: string;
}

// Command name is short: beyond that, it's not a command, it's text.
const MAX_TERM = 24;

/**
 * The command in typing, or `null`. It only applies **at the beginning of the message** — that's where
 * the bot reads the command — and only with one of the channel prefixes. A `!` in the middle of
 * "hi! how are you" doesn't open anything.
 */
export function commandInProgress(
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
    if (/\s/.test(term) || term.length > MAX_TERM) return null;
    return { start: 0, term, prefix };
  }
  return null;
}

const withoutAccents = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export interface CommandSuggestion {
  /**
 * Unique key in the list (`bot:command`).
 */
  key: string;
  /**
 * The bot channel prefix — this is what goes before the name.
 */
  prefix: string;
  name: string;
  description?: string;
  /**
 * Bot that answers; appears next to the list.
 */
  bot: string;
}

/**
 * Which matches the term, in the order in which the bots came. An empty term shows
 * everything: it's `!` alone, when you still don't know what to ask for.
 */
export function filterCommands(
  bots: BotWithCommands[],
  command: CommandInProgress,
  limit = 8,
): CommandSuggestion[] {
  const search = withoutAccents(command.term.trim());
  const suggestions: CommandSuggestion[] = [];
  for (const bot of bots) {
    const prefix = bot.prefix;
    if (!prefix) continue;
    const botName = bot.displayName ?? bot.userName;
    for (const item of bot.commands) {
      if (search && !withoutAccents(item.commandName).startsWith(search)) continue;
      suggestions.push({
        key: `${bot.id}:${item.commandName}`,
        prefix,
        name: item.commandName,
        ...(item.description ? { description: item.description } : {}),
        bot: botName,
      });
      if (suggestions.length >= limit) return suggestions;
    }
  }
  return suggestions;
}

/**
 * Swap what was typed with the chosen command. The space at the end already leaves the
 * cursor ready for arguments — and doesn't duplicate what was already there.
 */
export function applyCommand(
  text: string,
  command: CommandInProgress,
  suggestion: CommandSuggestion,
): { text: string; caret: number } {
  const after = text.slice(command.prefix.length + command.term.length);
  const space = after.startsWith(" ") ? "" : " ";
  const inserted = `${suggestion.prefix}${suggestion.name}${space}`;
  return { text: `${inserted}${after}`, caret: inserted.length };
}
