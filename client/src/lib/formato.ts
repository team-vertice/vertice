import { i18n } from "@/i18n";

/**
 * Current language for numbers, dates and times.
 */
const idioma = () => i18n.resolvedLanguage ?? i18n.language ?? "pt";

/**
 * Initials for the avatar: first letter of each word, maximum two.
 */
export function iniciais(name: string): string {
  return name
    .split(" ")
    .map((palavra) => palavra[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/**
 * Readable file size, with decimal point: "1.5 KB", "25 MB".
 */
export function formatarTamanho(bytes: number): string {
  const unidades = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let indice = 0;
  while (value >= 1024 && indice < unidades.length - 1) {
    value /= 1024;
    indice += 1;
  }
  const text =
    indice === 0 || value >= 10
      ? new Intl.NumberFormat(idioma(), {
          maximumFractionDigits: 0,
        }).format(Math.round(value))
      : new Intl.NumberFormat(idioma(), {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }).format(value);
  return `${text} ${unidades[indice]}`;
}

/**
 * Message time; from another day, with the date on the front.
 */
export function formatarHorario(momento: number, agora = Date.now()): string {
  const data = new Date(momento);
  const hora = new Intl.DateTimeFormat(idioma(), {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(data);
  if (data.toDateString() === new Date(agora).toDateString()) return hora;
  const dia = new Intl.DateTimeFormat(idioma(), {
    day: "2-digit",
    month: "2-digit",
  }).format(data);
  return `${dia} ${hora}`;
}
