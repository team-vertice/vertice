import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";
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
// The desktop preload exposes the device-wide preference before any page
// script runs. It wins over the server-injected language; the account profile
// is handled later by applyProfileLanguage.
const desktopLanguage =
  typeof window !== "undefined"
    ? normalizeLanguage(window.vertice?.preferenciasGlobais?.language)
    : null;

const instanceLanguage =
  desktopLanguage ??
  normalizeLanguage(
    typeof window !== "undefined" ? window.__VERTICE_IDIOMA__ : null,
  ) ??
  normalizeLanguage(import.meta.env.VITE_IDIOMA) ??
  DEFAULT_LANGUAGE;

const languageLoaders: Record<
  Language,
  () => Promise<{ default: Record<string, unknown> }>
> = {
  pt: () => import("@shared/i18n/locales/pt/common.json"),
  en: () => import("@shared/i18n/locales/en/common.json"),
  es: () => import("@shared/i18n/locales/es/common.json"),
};

const loaded = new Set<Language>();

async function loadResource(language: string): Promise<Language> {
  const code = normalizeLanguage(language) ?? DEFAULT_LANGUAGE;
  if (loaded.has(code)) return code;
  const module = await languageLoaders[code]();
  i18n.addResourceBundle(code, "translation", module.default, true, true);
  loaded.add(code);
  return code;
}

const detector = new LanguageDetector();
detector.addDetector({
  name: "instance",
  lookup() {
    return instanceLanguage;
  },
});

const initialized = i18n
  .use(detector)
  .use(initReactI18next)
  .init({
    lng: desktopLanguage ?? undefined,
    resources: {},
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

// Direct calls (`useLanguage`, the runtime and the tests) must wait for the
// locale chunk before switching, otherwise the UI flashes translation keys.
const nativeChangeLanguage = i18n.changeLanguage.bind(i18n);
i18n.changeLanguage = (async (
  language: string,
  callback?: (error: unknown, t: unknown) => void,
) => {
  const code = await loadResource(language);
  return nativeChangeLanguage(code, callback);
}) as typeof i18n.changeLanguage;

function applyLanguage(value: string): void {
  if (typeof document === "undefined") return;
  const language = normalizeLanguage(value) ?? DEFAULT_LANGUAGE;
  document.documentElement.lang = LOCALES[language];
  document.title = i18n.t("app.title");
}

i18n.on("languageChanged", applyLanguage);
i18n.on("initialized", () => {
  if (typeof window !== "undefined") {
    const boot = (window as unknown as { __i18nBoot?: Record<string, unknown> })
      .__i18nBoot;
    if (boot) boot.resolved = i18n.resolvedLanguage;
  }
});

export const i18nReady = initialized.then(async () => {
  const language = normalizeLanguage(i18n.resolvedLanguage) ?? DEFAULT_LANGUAGE;
  // The server protocol still speaks Portuguese; its messages are mapped from
  // this bundle even when the interface is in another language. Both chunks
  // load in parallel so the splash does not wait for one after the other.
  await Promise.all([
    loadResource(DEFAULT_LANGUAGE),
    language === DEFAULT_LANGUAGE
      ? Promise.resolve(DEFAULT_LANGUAGE)
      : loadResource(language),
  ]);
  if (i18n.resolvedLanguage !== language) await nativeChangeLanguage(language);
  else applyLanguage(language);
});

/**
 * Load the detected language before the first render. Every locale is a
 * separate chunk now; `ready()` is the one blocking load of the boot.
 */
export async function ready(): Promise<void> {
  try {
    await i18nReady;
    // The detector can still prefer the server-injected language, so the
    // device-wide choice is applied explicitly before the first render.
    const globalLanguage =
      typeof window !== "undefined"
        ? normalizeLanguage(window.vertice?.preferenciasGlobais?.language)
        : null;
    if (
      globalLanguage &&
      normalizeLanguage(i18n.resolvedLanguage) !== globalLanguage
    )
      await i18n.changeLanguage(globalLanguage);
  } catch {
    try {
      await loadResource(DEFAULT_LANGUAGE);
      await nativeChangeLanguage(DEFAULT_LANGUAGE);
    } catch {
      /* the boot still renders with the translation keys */
    }
  }
}

/** Valid `?lang=` from the URL, which overrides the account preference. */
export function forcedLanguageFromUrl(): Language | null {
  if (typeof window === "undefined") return null;
  return normalizeLanguage(new URLSearchParams(window.location.search).get("lang"));
}

export { i18n };
export type { Language };
