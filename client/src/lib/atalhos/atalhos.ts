// Atalhos de teclado, no formato de "accelerator" do Electron ("Ctrl+Shift+M"):
// é o que o processo principal registra como atalho global, e o navegador usa
// o mesmo texto para comparar.
import { i18n } from "@/i18n";

/** microfone = só mudo; som = só surdo; audio = surdo e mudo (o de antes). */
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

/** Formatos que o Electron aceita como accelerator. Exportado para a UI testar. */
const TECLAS_ACEITAS = new Set<string>([
  ...Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i)),
  ...Array.from({ length: 10 }, (_, i) => String(i)),
  ...Array.from({ length: 24 }, (_, i) => `F${i + 1}`),
  ...Array.from({ length: 10 }, (_, i) => `num${i}`),
  ...Object.values(ESPECIAIS),
]);
export const atalhoValido = (atalho: string): boolean => {
  const partes = atalho.split("+");
  const tecla = partes.at(-1) ?? "";
  const modificadores = partes.slice(0, -1);
  return (
    TECLAS_ACEITAS.has(tecla) &&
    modificadores.every((m) => ["Ctrl", "Alt", "Shift", "Super"].includes(m)) &&
    new Set(modificadores).size === modificadores.length
  );
};

/**
 * Pela tecla física (`code`), não pelo caractere: Shift+1 continua "1", e o
 * atalho não muda com o layout do teclado.
 */
function teclaDe(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code;
  if (/^Numpad[0-9]$/.test(code)) return `num${code.slice(6)}`;
  return ESPECIAIS[code] ?? null;
}

/** A combinação apertada, ou null se ainda não é um atalho completo. */
export function atalhoDoEvento(evento: KeyboardEvent): string | null {
  if (MODIFICADORES.has(evento.code)) return null;
  const tecla = teclaDe(evento.code);
  if (!tecla) return null;
  return [
    evento.ctrlKey && "Ctrl",
    evento.altKey && "Alt",
    evento.shiftKey && "Shift",
    evento.metaKey && "Super",
    tecla,
  ]
    .filter(Boolean)
    .join("+");
}

/**
 * Toda tecla física que o Electron conhece é permitida, sozinha ou combinada.
 * Quem pode reservar a tecla de verdade é o sistema operacional: se outro
 * programa já a usa, o processo principal devolve "em uso" para a tela.
 */
export function problemaDoAtalho(atalho: string): string | null {
  return atalhoValido(atalho) ? null : i18n.t("shortcuts.incomplete");
}

export const formatarAtalho = (atalho: string | null): string =>
  atalho ? atalho.split("+").join(" + ") : i18n.t("shortcuts.noShortcut");
