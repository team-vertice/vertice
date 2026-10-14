import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useAtalhos } from "@/stores/atalhos";
import { ConfiguracaoDeAtalhos } from "./ConfiguracaoDeAtalhos";

const apertar = (code: string, mods: KeyboardEventInit = {}) =>
  act(() => {
    document.dispatchEvent(new KeyboardEvent("keydown", { code, ...mods, bubbles: true, cancelable: true }));
  });

describe("configuração de atalhos", () => {
  beforeEach(() => {
    localStorage.clear();
    useAtalhos.setState({ atalhos: { microfone: "Ctrl+Shift+M", som: null, audio: "Ctrl+Shift+D" }, recusados: {}, capturando: false });
  });

  it("grava a próxima combinação apertada", () => {
    render(<ConfiguracaoDeAtalhos />);
    fireEvent.click(screen.getByTestId("alterar-atalho-microfone"));
    expect(useAtalhos.getState().capturando).toBe(true);
    apertar("ShiftLeft", { shiftKey: true });
    apertar("KeyK", { altKey: true, shiftKey: true });
    expect(useAtalhos.getState().atalhos.microfone).toBe("Alt+Shift+K");
    expect(screen.getByTestId("atalho-microfone")).toHaveTextContent("Alt + Shift + K");
    expect(useAtalhos.getState().capturando).toBe(false);
  });

  it("tecla sozinha é recusada e a gravação continua", () => {
    render(<ConfiguracaoDeAtalhos />);
    fireEvent.click(screen.getByTestId("alterar-atalho-audio"));
    apertar("KeyM");
    expect(screen.getByTestId("problema-do-atalho")).toBeInTheDocument();
    expect(useAtalhos.getState().atalhos.audio).toBe("Ctrl+Shift+D");
    apertar("F10");
    expect(useAtalhos.getState().atalhos.audio).toBe("F10");
  });

  it("Esc desiste sem mudar nada", () => {
    render(<ConfiguracaoDeAtalhos />);
    fireEvent.click(screen.getByTestId("alterar-atalho-microfone"));
    apertar("Escape");
    expect(useAtalhos.getState().atalhos.microfone).toBe("Ctrl+Shift+M");
    expect(useAtalhos.getState().capturando).toBe(false);
  });

  it("mostra as três ações, e o só-som começa sem tecla", () => {
    render(<ConfiguracaoDeAtalhos />);
    const rotulos = [...document.querySelectorAll(".hotkey-label")].map((r) => r.firstChild?.textContent?.trim());
    expect(rotulos).toEqual(["Mudo", "Surdo", "Ambos"]);
    expect(screen.getByTestId("atalho-som")).toHaveTextContent("sem atalho");
  });

  it("remover deixa a ação sem atalho", () => {
    render(<ConfiguracaoDeAtalhos />);
    fireEvent.click(screen.getByTestId("remover-atalho-audio"));
    expect(screen.getByTestId("atalho-audio")).toHaveTextContent("sem atalho");
  });

  it("mostra quando o sistema recusou um atalho", () => {
    useAtalhos.setState({ recusados: { microfone: "em uso por outro programa" } });
    render(<ConfiguracaoDeAtalhos />);
    expect(screen.getByRole("alert")).toHaveTextContent("em uso por outro programa");
  });
});
