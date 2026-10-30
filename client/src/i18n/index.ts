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
  normalizeLanguage,
  type Idioma,
} from "./languages";

/**
 * Order of precedence:
 *   1. `?lang=` (testing/debugging; does not persist)
 *   2. Preference saved on this device
 *   3. `VERTICE_IDIOMA` injected by the server (or `VITE_IDIOMA` in the build)
 *   4. browser language
 *   5. `pt`
 *
 * The account preference goes over this when there is a session: the
 * runtime calls `i18n.changeLanguage` as soon as the profile arrives.
 */
const instanceLanguage =
  normalizeLanguage(
    typeof window !== "undefined" ? window.__VERTICE_IDIOMA__ : null,
  ) ??
  normalizeLanguage(import.meta.env.VITE_IDIOMA) ??
  IDIOMA_PADRAO;

const detector = new LanguageDetector();
detector.addDetector({
  name: "instancia",
  lookup() {
    return instanceLanguage;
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

function aplicarIdioma(value: string): void {
  if (typeof document === "undefined") return;
  const language = normalizeLanguage(value) ?? IDIOMA_PADRAO;
  document.documentElement.lang = LOCALES[language];
  document.title = i18n.t("app.title");
}

aplicarIdioma(i18n.resolvedLanguage ?? IDIOMA_PADRAO);
i18n.on("languageChanged", aplicarIdioma);

/** Valid `?lang=` from the URL, which overrides the account preference. */
export function idiomaForcadoPelaUrl(): Idioma | null {
  if (typeof window === "undefined") return null;
  return normalizeLanguage(new URLSearchParams(window.location.search).get("lang"));
}

export { i18n };
export type { Idioma };
