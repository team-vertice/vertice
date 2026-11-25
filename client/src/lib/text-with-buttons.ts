/**
 * The text of a button item has buttons inside: each `[key]` that exists in
 * `actions` becomes a button, and the rest is text. Pure (and tested) parser because
 * the component only draws what comes out of here — no HTML coming from the bot.
 */
import type { ButtonAction } from "@/types/domain";

export type TextPart =
  | { type: "text"; value: string }
  | { type: "button"; key: string; action: ButtonAction; index: number };

/**
 * Ceiling of buttons by text (the server refuses above this).
 */
export const MAX_MARKS = 3;

/**
 * The same server normalization: `[Open Music]` and the key `open music`
 * are the same thing (no case, no extra spaces).
 */
export const normalizeKey = (raw: unknown): string =>
  String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/**
 * Breaks the text into pieces, in the order they appear.
 *
 * A key without a corresponding action continues as **text** (including brackets):
 * the bot sees what it sent and nothing disappears from the screen without explanation.
 *
 * @param text Text announced by the bot.
 * @param actions Key → action, of the item.
 * @param maximum How many `[key]` become buttons.
 */
export function textParts(
  text: unknown,
  actions: Record<string, ButtonAction> = {},
  maximum = MAX_MARKS,
): TextPart[] {
  const raw = String(text ?? "");
  if (!raw) return [];
  // The table comes from the server already normalized; normalizing again is cheap and
  // accepts any origin (a bot that assembles `actions` by hand, for example).
  const table = new Map<string, ButtonAction>();
  for (const [key, action] of Object.entries(actions)) {
    const normalized = normalizeKey(key);
    if (!table.has(normalized)) table.set(normalized, action);
  }

  const parts: TextPart[] = [];
  const brand = /\[([^\]\n]{1,32})\]/g;
  let last = 0;
  let buttons = 0;
  for (const match of raw.matchAll(brand)) {
    const key = normalizeKey(match[1]);
    const start = match.index ?? 0;
    const before = raw.slice(last, start);
    if (before) parts.push({ type: "text", value: before });
    const action = table.get(key);
    if (!action || buttons >= maximum) {
      parts.push({ type: "text", value: match[0] });
    } else {
      parts.push({ type: "button", key, action, index: buttons });
      buttons += 1;
    }
    last = start + match[0].length;
  }
  const rest = raw.slice(last);
  if (rest) parts.push({ type: "text", value: rest });
  return parts;
}

/**
 * How many buttons the text actually has (key with action, inside the ceiling).
 */
export const countTextButtons = (
  text: unknown,
  actions: Record<string, ButtonAction> = {},
): number => textParts(text, actions).filter((part) => part.type === "button").length;
