import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { i18n } from "@/i18n";

afterEach(async () => {
  cleanup();
  localStorage.clear();
  // Cada teste começa em português, como a instância padrão.
  await i18n.changeLanguage("pt");
});
