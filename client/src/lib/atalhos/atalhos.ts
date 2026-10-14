// Atalhos de teclado, no formato de "accelerator" do Electron ("Ctrl+Shift+M"):
// é o que o processo principal registra como atalho global, e o navegador usa
// o mesmo texto para comparar.

/** microfone = só mudo; som = só surdo; audio = surdo e mudo (o de antes). */
export type AcaoDeAtalho = "microfone" | "som" | "audio";
export const ACOES_DE_ATALHO: readonly AcaoDeAtalho[] = ["microfone", "som", "audio"];

const MODIFICADORES = new Set([
  "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight",
  "AltLeft", "AltRight", "MetaLeft", "MetaRight", "OSLeft", "OSRight",
]);

const ESPECIAIS: Record<string, string> = {
  Space: "Space",
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  Insert: "Insert",
  Delete: "Delete",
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
 * No desktop o atalho é global: vale com o app em segundo plano. Uma tecla
 * comum sozinha seria tirada do sistema inteiro — ninguém mais conseguiria
 * digitá-la. Por isso: modificador ou tecla F.
 */
export function problemaDoAtalho(atalho: string): string | null {
  const partes = atalho.split("+");
  const temModificador = partes.length > 1;
  const ehTeclaF = /^F([1-9]|1[0-9]|2[0-4])$/.test(partes.at(-1) ?? "");
  return temModificador || ehTeclaF
    ? null
    : "Use Ctrl, Alt, Shift ou Super junto, ou uma tecla F: sozinha, a tecla deixaria de funcionar nos outros programas.";
}

export const formatarAtalho = (atalho: string | null): string =>
  atalho ? atalho.split("+").join(" + ") : "sem atalho";
