import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll } from "vitest";
import { cleanup } from "@testing-library/react";
import { i18n, i18nReady } from "@/i18n";

beforeAll(async () => {
  // The non-default locales are loaded on demand; tests that switch to them
  // expect the dictionaries to be present.
  await i18nReady;
  await i18n.loadLanguages("pt");
  await i18n.changeLanguage("pt");
});

afterEach(async () => {
  cleanup();
  localStorage.clear();
  // Each test starts in Portuguese, like the default instance.
  await i18n.changeLanguage("pt");
});
