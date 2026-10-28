import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { i18n } from "@/i18n";

afterEach(async () => {
  cleanup();
  localStorage.clear();
  // Each test starts in Portuguese, like the default instance.
  await i18n.changeLanguage("pt");
});
