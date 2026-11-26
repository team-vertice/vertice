// Only the notification's fixed label; title and body come from the client,
// already in the language the person chose.
const TEXTS = {
  pt: "Fechar",
  en: "Close",
  es: "Cerrar",
};

const normalize = (value) => {
  const base = String(value ?? "")
    .trim()
    .toLowerCase()
    .split(/[-_]/)[0];
  return base === "pt" || base === "en" || base === "es" ? base : null;
};

const language =
  normalize(new URLSearchParams(location.search).get("lang")) ??
  normalize(navigator.language) ??
  "pt";

document.documentElement.lang = language === "pt" ? "pt-BR" : language;
document.querySelector("#fechar").setAttribute("aria-label", TEXTS[language]);
