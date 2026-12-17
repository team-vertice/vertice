import { i18n } from "@/i18n";

/**
 * Current language for numbers, dates and times.
 */
const language = () => i18n.resolvedLanguage ?? i18n.language ?? "pt";

/**
 * Initials for the avatar: first letter of each word, maximum two.
 */
export function initials(name: string): string {
  if (!name) return "";

  return name
    .split(" ")
    .map((word) => word[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/**
 * Readable file size, with decimal point: "1.5 KB", "25 MB".
 */
export function formatFileSize(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  const text =
    index === 0 || value >= 10
      ? new Intl.NumberFormat(language(), {
          maximumFractionDigits: 0,
        }).format(Math.round(value))
      : new Intl.NumberFormat(language(), {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }).format(value);
  return `${text} ${units[index]}`;
}

/**
 * Message time; from another day, with the date on the front.
 */
export function formatTime(moment: number, now = Date.now()): string {
  const date = new Date(moment);
  const time = new Intl.DateTimeFormat(language(), {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  if (date.toDateString() === new Date(now).toDateString()) return time;
  const day = new Intl.DateTimeFormat(language(), {
    day: "2-digit",
    month: "2-digit",
  }).format(date);
  return `${day} ${time}`;
}
