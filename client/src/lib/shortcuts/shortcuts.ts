// Atalhos de teclado, no formato de "accelerator" do Electron ("Ctrl+Shift+M"):
// is what the main process registers as a global shortcut, and the browser uses
// the same text to compare.
import { i18n } from "@/i18n";

/**
 * microphone = mute only; sound = only deafened; audio = deafened and dumb (as before).
 */
export type AcaoDeAtalho = "microfone" | "som" | "audio";
export const ACOES_DE_ATALHO: readonly AcaoDeAtalho[] = ["microfone", "som", "audio"];

const MODIFICADORES = new Set([
  "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight",
  "AltLeft", "AltRight", "MetaLeft", "MetaRight", "OSLeft", "OSRight",
]);

const ESPECIAIS: Record<string, string> = {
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
const TECLAS_ACEITAS = new Set<string>([
  ...Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i)),
  ...Array.from({ length: 10 }, (_, i) => String(i)),
  ...Array.from({ length: 24 }, (_, i) => `F${i + 1}`),
  ...Array.from({ length: 10 }, (_, i) => `num${i}`),
  ...Object.values(ESPECIAIS),
]);
export const atalhoValido = (shortcut: string): boolean => {
  const partes = shortcut.split("+");
  const key = partes.at(-1) ?? "";
  const modificadores = partes.slice(0, -1);
  return (
    TECLAS_ACEITAS.has(key) &&
    modificadores.every((m) => ["Ctrl", "Alt", "Shift", "Super"].includes(m)) &&
    new Set(modificadores).size === modificadores.length
  );
};

/**
 * By the physical key (`code`), not by the character: Shift+1 remains "1", and the
 * shortcut does not change with keyboard layout.
 */
function teclaDe(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code;
  if (/^Numpad[0-9]$/.test(code)) return `num${code.slice(6)}`;
  return ESPECIAIS[code] ?? null;
}

/**
 * The tight combination, or null if it's not already a complete shortcut.
 */
export function atalhoDoEvento(event: KeyboardEvent): string | null {
  if (MODIFICADORES.has(event.code)) return null;
  const key = teclaDe(event.code);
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
 * The operating system can actually reserve the key: if something else
 * program already uses it, the main process returns "in use" to the screen.
 */
export function problemaDoAtalho(shortcut: string): string | null {
  return atalhoValido(shortcut) ? null : i18n.t("shortcuts.incomplete");
}

export const formatarAtalho = (shortcut: string | null): string =>
  shortcut ? shortcut.split("+").join(" + ") : i18n.t("shortcuts.noShortcut");
