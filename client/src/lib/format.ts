import { i18n } from "@/i18n";

/**
 * Current language for numbers, dates and times.
 */
const language = () => i18n.resolvedLanguage ?? i18n.language ?? "pt";

/**
 * Initials for the avatar: first letter of each word, maximum two.
 */
export function initials(name: string): string {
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
      ? new Intl.NumberFormat(language(), {
          maximumFractionDigits: 0,
        }).format(Math.round(value))
      : new Intl.NumberFormat(language(), {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }).format(value);
  return `${text} ${unidades[indice]}`;
}

/**
 * Message time; from another day, with the date on the front.
 */
export function formatarHorario(momento: number, now = Date.now()): string {
  const data = new Date(momento);
  const time = new Intl.DateTimeFormat(language(), {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(data);
  if (data.toDateString() === new Date(now).toDateString()) return time;
  const day = new Intl.DateTimeFormat(language(), {
    day: "2-digit",
    month: "2-digit",
  }).format(data);
  return `${day} ${time}`;
}
