import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { STORAGE } from "@/config";
import { i18n } from "@/i18n";
import { LanguageSelector } from "./LanguageSelector";

describe("LanguageSelector", () => {
  it("changes the language, saves it on the device and updates the document", async () => {
    const user = userEvent.setup();
    render(<LanguageSelector />);

    const select = screen.getByTestId(
      "language-selector",
    ) as HTMLSelectElement;
    expect(select.value).toBe("pt");
    expect(screen.getByLabelText("Idioma")).toBe(select);

    await user.selectOptions(select, "en");

    expect(i18n.resolvedLanguage).toBe("en");
    expect(localStorage.getItem(STORAGE.language)).toBe("en");
    expect(document.documentElement.lang).toBe("en-US");
    expect(screen.getByLabelText("Language")).toBe(select);
  });
});
