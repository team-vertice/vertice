import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";
import pt from "@shared/i18n/locales/pt/common.json";
import en from "@shared/i18n/locales/en/common.json";
import es from "@shared/i18n/locales/es/common.json";
import { ARMAZENAMENTO } from "@/config";
import {
  IDIOMA_PADRAO,
  IDIOMAS,
  LOCALES,
  normalizarIdioma,
  type Idioma,
} from "./idiomas";

/**
 * Ordem de precedência:
 *   1. `?lang=` (testes/depuração; não persiste)
 *   2. preferência salva neste dispositivo
 *   3. `VERTICE_IDIOMA` injetado pelo servidor (ou `VITE_IDIOMA` na build)
 *   4. idioma do navegador
 *   5. `pt`
 *
 * A preferência da conta entra por cima disto quando houver sessão: o
 * runtime chama `i18n.changeLanguage` assim que o perfil chega.
 */
const idiomaDaInstancia =
  normalizarIdioma(
    typeof window !== "undefined" ? window.__VERTICE_IDIOMA__ : null,
  ) ??
  normalizarIdioma(import.meta.env.VITE_IDIOMA) ??
  IDIOMA_PADRAO;

const detector = new LanguageDetector();
detector.addDetector({
  name: "instancia",
  lookup() {
    return idiomaDaInstancia;
  },
});

void i18n
  .use(detector)
  .use(initReactI18next)
  .init({
    resources: {
      pt: { translation: pt },
      en: { translation: en },
      es: { translation: es },
    },
    supportedLngs: [...IDIOMAS],
    nonExplicitSupportedLngs: true,
    load: "languageOnly",
    fallbackLng: IDIOMA_PADRAO,
    detection: {
      order: ["querystring", "localStorage", "instancia", "navigator"],
      lookupQuerystring: "lang",
      lookupLocalStorage: ARMAZENAMENTO.idioma,
      caches: [],
    },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });

function aplicarIdioma(valor: string): void {
  if (typeof document === "undefined") return;
  const idioma = normalizarIdioma(valor) ?? IDIOMA_PADRAO;
  document.documentElement.lang = LOCALES[idioma];
}

aplicarIdioma(i18n.resolvedLanguage ?? IDIOMA_PADRAO);
i18n.on("languageChanged", aplicarIdioma);

export { i18n };
export type { Idioma };
