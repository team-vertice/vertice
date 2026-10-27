import { describe, expect, it } from "vitest";
import { i18n } from "@/i18n";
import { traduzirMensagemDoServidor } from "./mensagensDoServidor";

describe("mensagens do servidor", () => {
  it("traduz uma mensagem exata para o idioma da interface", async () => {
    await i18n.changeLanguage("en");
    expect(traduzirMensagemDoServidor("Sala não encontrada.")).toBe(
      "Room not found.",
    );
  });

  it("traduz modelos com parâmetros", async () => {
    await i18n.changeLanguage("en");
    expect(
      traduzirMensagemDoServidor("A senha precisa de 5 caracteres ou mais."),
    ).toBe("The password needs 5 characters or more.");
    expect(traduzirMensagemDoServidor("Permissão desconhecida: foo.")).toBe(
      "Unknown permission: foo.",
    );
  });

  it("mantém o texto original quando não conhece a mensagem", async () => {
    await i18n.changeLanguage("es");
    expect(traduzirMensagemDoServidor("Algo que o servidor inventou.")).toBe(
      "Algo que o servidor inventou.",
    );
  });
});
