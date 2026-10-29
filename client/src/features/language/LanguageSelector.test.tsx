import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ARMAZENAMENTO } from "@/config";
import { i18n } from "@/i18n";
import { SeletorDeIdioma } from "./LanguageSelector";

describe("SeletorDeIdioma", () => {
  it("troca o idioma, salva no dispositivo e atualiza o documento", async () => {
    const user = userEvent.setup();
    render(<SeletorDeIdioma />);

    const select = screen.getByTestId(
      "seletor-de-idioma",
    ) as HTMLSelectElement;
    expect(select.value).toBe("pt");
    expect(screen.getByLabelText("Idioma")).toBe(select);

    await user.selectOptions(select, "en");

    expect(i18n.resolvedLanguage).toBe("en");
    expect(localStorage.getItem(ARMAZENAMENTO.idioma)).toBe("en");
    expect(document.documentElement.lang).toBe("en-US");
    expect(screen.getByLabelText("Language")).toBe(select);
  });
});
