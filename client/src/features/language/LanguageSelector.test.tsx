import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STORAGE } from "@/config";
import { i18n } from "@/i18n";
import { LanguageSelector } from "./LanguageSelector";

describe("LanguageSelector", () => {
  afterEach(() => {
    delete (window as { vertice?: unknown }).vertice;
  });

  it("changes the language, saves it on the device and updates the document", async () => {
    const save = vi.fn(async () => ({}));
    (window as { vertice?: unknown }).vertice = {
      desktop: true,
      salvarPreferencias: save,
    };
    const user = userEvent.setup();
    render(<LanguageSelector />);

    const select = screen.getByTestId(
      "language-selector",
    ) as HTMLSelectElement;
    expect(select.value).toBe("pt");
    expect(screen.getByLabelText("Idioma")).toBe(select);

    await user.selectOptions(select, "en");
    await waitFor(() => expect(i18n.resolvedLanguage).toBe("en"));

    expect(i18n.resolvedLanguage).toBe("en");
    expect(localStorage.getItem(STORAGE.language)).toBe("en");
    expect(save).toHaveBeenCalledWith({ language: "en" });
    expect(document.documentElement.lang).toBe("en-US");
    expect(screen.getByLabelText("Language")).toBe(select);
  });
});
