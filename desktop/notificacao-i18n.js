// Only the notification's fixed label; title and body come from the client,
// already in the language the person chose.
const TEXTOS = {
  pt: "Fechar",
  en: "Close",
  es: "Cerrar",
};

const normalizar = (valor) => {
  const base = String(valor ?? "")
    .trim()
    .toLowerCase()
    .split(/[-_]/)[0];
  return base === "pt" || base === "en" || base === "es" ? base : null;
};

const idioma =
  normalizar(new URLSearchParams(location.search).get("lang")) ??
  normalizar(navigator.language) ??
  "pt";

document.documentElement.lang = idioma === "pt" ? "pt-BR" : idioma;
document.querySelector("#fechar").setAttribute("aria-label", TEXTOS[idioma]);
