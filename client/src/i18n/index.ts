import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";
import pt from "@shared/i18n/locales/pt/common.json";
import en from "@shared/i18n/locales/en/common.json";
import es from "@shared/i18n/locales/es/common.json";
import { STORAGE } from "@/config";
import {
  DEFAULT_LANGUAGE,
  LANGUAGES,
  LOCALES,
  normalizeLanguage,
  type Language,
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
  DEFAULT_LANGUAGE;

const detector = new LanguageDetector();
detector.addDetector({
  name: "instance",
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
    supportedLngs: [...LANGUAGES],
    nonExplicitSupportedLngs: true,
    load: "languageOnly",
    fallbackLng: DEFAULT_LANGUAGE,
    detection: {
      order: ["querystring", "localStorage", "instance", "navigator"],
      lookupQuerystring: "lang",
      lookupLocalStorage: STORAGE.language,
      caches: [],
    },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });

function applyLanguage(value: string): void {
  if (typeof document === "undefined") return;
  const language = normalizeLanguage(value) ?? DEFAULT_LANGUAGE;
  document.documentElement.lang = LOCALES[language];
  document.title = i18n.t("app.title");
}

applyLanguage(i18n.resolvedLanguage ?? DEFAULT_LANGUAGE);
i18n.on("languageChanged", applyLanguage);

/** Valid `?lang=` from the URL, which overrides the account preference. */
export function forcedLanguageFromUrl(): Language | null {
  if (typeof window === "undefined") return null;
  return normalizeLanguage(new URLSearchParams(window.location.search).get("lang"));
}

export { i18n };
export type { Language };
