// Keyboard shortcuts in Electron "accelerator" format ("Ctrl+Shift+M"):
// the main process registers them as global shortcuts, and the browser uses
// the same text to compare.
import { i18n } from "@/i18n";

/**
 * microphone = mute only; sound = only deafened; audio = deafened and muted (as before).
 */
export type ShortcutAction = "microfone" | "som" | "audio";
export const SHORTCUT_ACTIONS: readonly ShortcutAction[] = ["microfone", "som", "audio"];

const MODIFIERS = new Set([
  "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight",
  "AltLeft", "AltRight", "MetaLeft", "MetaRight", "OSLeft", "OSRight",
]);

const SPECIAL_KEYS: Record<string, string> = {
  Space: "Space", Enter: "Return", Escape: "Esc", Tab: "Tab", Backspace: "Backspace",
  CapsLock: "Capslock", NumLock: "Numlock", ScrollLock: "Scrolllock", Pause: "Pause",
  ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right",
  Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown", Insert: "Insert", Delete: "Delete",
  Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\",
  Semicolon: ";", Quote: "'", Backquote: "`", Comma: ",", Period: ".", Slash: "/", IntlBackslash: "\\",
  NumpadAdd: "numadd", NumpadSubtract: "numsub", NumpadMultiply: "nummult", NumpadDivide: "numdiv",
  NumpadDecimal: "numdec", NumpadEnter: "numenter",
  MediaPlayPause: "MediaPlayPause", MediaStop: "MediaStop", MediaTrackNext: "MediaNextTrack",
  MediaTrackPrevious: "MediaPreviousTrack", AudioVolumeUp: "VolumeUp", AudioVolumeDown: "VolumeDown",
  AudioVolumeMute: "VolumeMute",
};

/**
 * Formats that Electron accepts as an accelerator. Exported to the UI to test.
 */
const ACCEPTED_KEYS = new Set<string>([
  ...Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i)),
  ...Array.from({ length: 10 }, (_, i) => String(i)),
  ...Array.from({ length: 24 }, (_, i) => `F${i + 1}`),
  ...Array.from({ length: 10 }, (_, i) => `num${i}`),
  ...Object.values(SPECIAL_KEYS),
]);
export const isValidShortcut = (shortcut: string): boolean => {
  const parts = shortcut.split("+");
  const key = parts.at(-1) ?? "";
  const modifiers = parts.slice(0, -1);
  return (
    ACCEPTED_KEYS.has(key) &&
    modifiers.every((modifier) => ["Ctrl", "Alt", "Shift", "Super"].includes(modifier)) &&
    new Set(modifiers).size === modifiers.length
  );
};

/**
 * By the physical key (`code`), not by the character: Shift+1 remains "1", and the
 * shortcut does not change with keyboard layout.
 */
function keyFromCode(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code;
  if (/^Numpad[0-9]$/.test(code)) return `num${code.slice(6)}`;
  return SPECIAL_KEYS[code] ?? null;
}

/**
 * The key combination, or null if it is not already a complete shortcut.
 */
export function shortcutFromEvent(event: KeyboardEvent): string | null {
  if (MODIFIERS.has(event.code)) return null;
  const key = keyFromCode(event.code);
  if (!key) return null;
  return [
    event.ctrlKey && "Ctrl",
    event.altKey && "Alt",
    event.shiftKey && "Shift",
    event.metaKey && "Super",
    key,
  ]
    .filter(Boolean)
    .join("+");
}

/**
 * Every physical key that Electron knows is allowed, alone or in combination.
 * The operating system can actually reserve the key: if another program
 * already uses it, the main process returns "in use" to the screen.
 */
export function shortcutProblem(shortcut: string): string | null {
  return isValidShortcut(shortcut) ? null : i18n.t("shortcuts.incomplete");
}

export const formatShortcut = (shortcut: string | null): string =>
  shortcut ? shortcut.split("+").join(" + ") : i18n.t("shortcuts.noShortcut");
