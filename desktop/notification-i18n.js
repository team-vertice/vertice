// Only the notification's fixed label; title and body come from the client,
// already in the language the person chose.
const TEXTOS = {
  pt: "Fechar",
  en: "Close",
  es: "Cerrar",
};

const normalizar = (value) => {
  const base = String(value ?? "")
    .trim()
    .toLowerCase()
    .split(/[-_]/)[0];
  return base === "pt" || base === "en" || base === "es" ? base : null;
};

const language =
  normalizar(new URLSearchParams(location.search).get("lang")) ??
  normalizar(navigator.language) ??
  "pt";

document.documentElement.lang = language === "pt" ? "pt-BR" : language;
document.querySelector("#fechar").setAttribute("aria-label", TEXTOS[language]);
