// Mentions `@` in composer: discover the passage being typed and
// filter who can be called. Pure functions — the component only draws, and the
// test does not need DOM.
import type { ChannelPerson } from "@/types/signaling-internal";

export interface MentionInProgress {
  /**
 * Where the `@` begins, in the text.
 */
  start: number;
  /**
 * What has already been typed after `@` (empty right after it).
 */
  term: string;
}

// The display name is up to 20 characters: beyond that it is not a mention, it is text.
const MAX_TERM = 20;

/**
 * The mention snippet around the cursor, or `null`. The `@` is only valid at the beginning of the
 * text or after a space — `email@ana.com` is not a mention, and a space after
 * `@` ends the mention (the name may have a space, but then it was already chosen in the
 * list, which inserts the entire name at once).
 */
export function mentionInProgress(text: string, caret: number): MentionInProgress | null {
  const until = Math.max(0, Math.min(caret, text.length));
  const before = text.slice(0, until);
  const at = before.lastIndexOf("@");
  if (at < 0) return null;
  const term = before.slice(at + 1);
  if (term.length > MAX_TERM) return null;
  if (/[\s@]/.test(term)) return null;
  const previous = at > 0 ? before[at - 1] : "";
  if (previous && !/\s/.test(previous)) return null;
  return { start: at, term };
}

/**
 * Compare without accents or case: "joao" matches "João".
 */
const withoutAccents = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export interface MentionSuggestion {
  /**
 * Display name: this is what the list shows.
 */
  name: string;
  /**
 * `@login` — what goes into the text. No space, unique and stable: the handle does not
 * change when the person changes their display name, so the mention doesn't break.
 */
  handle: string;
  person: ChannelPerson;
}

/**
 * Who matches the term: by nickname and login. Whoever is online comes first,
 * because the list is used to call someone who is there now.
 */
export function filterMentions(
  people: ChannelPerson[],
  term: string,
  limit = 6,
): MentionSuggestion[] {
  const search = withoutAccents(term.trim());
  return people
    .map((person) => ({
      person,
      name: person.displayName ?? person.userName,
      handle: person.userName,
    }))
    .filter(
      ({ name, handle }) =>
        !search ||
        withoutAccents(name).startsWith(search) ||
        withoutAccents(handle).startsWith(search),
    )
    .sort(
      (a, b) =>
        Number(b.person.online) - Number(a.person.online) ||
        a.name.localeCompare(b.name, "pt-BR"),
    )
    .slice(0, limit);
}

/**
 * Swaps the typed excerpt with the chosen mention and tells where the cursor is.
 * The end of the passage is the next space — not the cursor, which may be in the middle of
 * a name that the person started typing.
 */
export function applyMention(
  text: string,
  mention: MentionInProgress,
  caret: number,
  handle: string,
): { text: string; caret: number } {
  const before = text.slice(0, mention.start);
  const rest = text.slice(Math.max(caret, mention.start + 1));
  const breakIndex = rest.search(/[\s@]/);
  const after = breakIndex < 0 ? "" : rest.slice(breakIndex);
  // The space at the end separates the mention from what comes after — but does not duplicate what
  // was already there.
  const space = after.startsWith(" ") ? "" : " ";
  const inserted = `@${handle}${space}`;
  return { text: `${before}${inserted}${after}`, caret: before.length + inserted.length };
}

export interface HighlightedPart {
  text: string;
  /**
 * `null` = common text; `other`/`mine` = mention of someone/me.
 */
  mention: null | "other" | "mine";
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Separates the text into the mentions that exist (`@handle`) and the rest, for the drawing
 * to paint just them. `@` is only valid at the beginning or after a space — `email@ana.com`
 * is not a mention — and the handle must end there (otherwise `@ana` would match inside
 * `@anabela`).
 */
export function highlightMentions(
  text: string,
  handles: readonly string[],
  myHandle?: string | null,
): HighlightedPart[] {
  const valid = [...new Set(handles.filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  );
  if (!valid.length || !text.includes("@"))
    return [{ text, mention: null }];

  const pattern = new RegExp(
    `(^|[^\\w@])@(${valid.map(escape).join("|")})(?![\\w.-])`,
    "gi",
  );
  const me = String(myHandle ?? "").toLowerCase();
  const pieces: HighlightedPart[] = [];
  let last = 0;
  for (const found of text.matchAll(pattern)) {
    const start = (found.index ?? 0) + (found[1]?.length ?? 0);
    const end = start + 1 + (found[2]?.length ?? 0);
    if (start > last)
      pieces.push({ text: text.slice(last, start), mention: null });
    pieces.push({
      text: text.slice(start, end),
      mention:
        me && found[2]?.toLowerCase() === me ? "mine" : "other",
    });
    last = end;
  }
  if (last < text.length)
    pieces.push({ text: text.slice(last), mention: null });
  return pieces;
}
