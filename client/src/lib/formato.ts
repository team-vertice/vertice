import { i18n } from "@/i18n";

/**
 * Current language for numbers, dates and times.
 */
const idioma = () => i18n.resolvedLanguage ?? i18n.language ?? "pt";

/**
 * Initials for the avatar: first letter of each word, maximum two.
 */
export function iniciais(nome: string): string {
  return nome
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
  let valor = bytes;
  let indice = 0;
  while (valor >= 1024 && indice < unidades.length - 1) {
    valor /= 1024;
    indice += 1;
  }
  const texto =
    indice === 0 || valor >= 10
      ? new Intl.NumberFormat(idioma(), {
          maximumFractionDigits: 0,
        }).format(Math.round(valor))
      : new Intl.NumberFormat(idioma(), {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }).format(valor);
  return `${texto} ${unidades[indice]}`;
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
