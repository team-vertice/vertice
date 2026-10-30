import { describe, expect, it } from "vitest";
import { i18n } from "@/i18n";
import { translateServerMessage } from "./serverMessages";

describe("server messages", () => {
  it("translates an exact message into the interface language", async () => {
    await i18n.changeLanguage("en");
    expect(translateServerMessage("Room não encontrada.")).toBe(
      "Room not found.",
    );
  });

  it("translates models with parameters", async () => {
    await i18n.changeLanguage("en");
    expect(
      translateServerMessage("A senha precisa de 5 caracteres ou mais."),
    ).toBe("The password needs 5 characters or more.");
    expect(translateServerMessage("Permissão desconhecida: foo.")).toBe(
      "Unknown permission: foo.",
    );
  });

  it("keeps the original text when you don't know the message", async () => {
    await i18n.changeLanguage("es");
    expect(translateServerMessage("Algo que o servidor inventou.")).toBe(
      "Algo que o servidor inventou.",
    );
  });
});
