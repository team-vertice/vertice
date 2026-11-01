import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useShortcuts } from "@/stores/shortcuts";
import { ConfiguracaoDeAtalhos } from "./ShortcutSettings";

const apertar = (code: string, mods: KeyboardEventInit = {}) =>
  act(() => {
    document.dispatchEvent(new KeyboardEvent("keydown", { code, ...mods, bubbles: true, cancelable: true }));
  });

describe("shortcuts configuration", () => {
  beforeEach(() => {
    localStorage.clear();
    useShortcuts.setState({ atalhos: { microfone: "Ctrl+Shift+M", som: null, audio: "Ctrl+Shift+D" }, recusados: {}, capturando: false });
  });

  it("records the next key combination pressed", () => {
    render(<ConfiguracaoDeAtalhos />);
    fireEvent.click(screen.getByTestId("alterar-atalho-microfone"));
    expect(useShortcuts.getState().capturando).toBe(true);
    apertar("ShiftLeft", { shiftKey: true });
    apertar("KeyK", { altKey: true, shiftKey: true });
    expect(useShortcuts.getState().atalhos.microfone).toBe("Alt+Shift+K");
    expect(screen.getByTestId("atalho-microfone")).toHaveTextContent("Alt + Shift + K");
    expect(useShortcuts.getState().capturando).toBe(false);
  });

  it("accepts a key alone", () => {
    render(<ConfiguracaoDeAtalhos />);
    fireEvent.click(screen.getByTestId("alterar-atalho-audio"));
    apertar("KeyM");
    expect(useShortcuts.getState().atalhos.audio).toBe("M");
    expect(useShortcuts.getState().capturando).toBe(false);
  });

  it("Esc gives up without changing anything", () => {
    render(<ConfiguracaoDeAtalhos />);
    fireEvent.click(screen.getByTestId("alterar-atalho-microfone"));
    apertar("Escape");
    expect(useShortcuts.getState().atalhos.microfone).toBe("Ctrl+Shift+M");
    expect(useShortcuts.getState().capturando).toBe(false);
  });

  it("shows the three actions, and the sound starts without a key", () => {
    render(<ConfiguracaoDeAtalhos />);
    const rotulos = [...document.querySelectorAll(".hotkey-label")].map((r) => r.firstChild?.textContent?.trim());
    expect(rotulos).toEqual(["Mudo", "Surdo", "Ambos"]);
    expect(screen.getByTestId("atalho-som")).toHaveTextContent("sem atalho");
  });

  it("removing leaves the action without shortcut", () => {
    render(<ConfiguracaoDeAtalhos />);
    fireEvent.click(screen.getByTestId("remover-atalho-audio"));
    expect(screen.getByTestId("atalho-audio")).toHaveTextContent("sem atalho");
  });

  it("shows when the system refused a shortcut", () => {
    useShortcuts.setState({ recusados: { microfone: "in use by another program" } });
    render(<ConfiguracaoDeAtalhos />);
    expect(screen.getByRole("alert")).toHaveTextContent(/em uso por outro programa|in use by another program/);
  });
});
