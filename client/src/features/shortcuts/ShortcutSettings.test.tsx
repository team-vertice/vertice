import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useAtalhos } from "@/stores/shortcuts";
import { ConfiguracaoDeAtalhos } from "./ShortcutSettings";

const apertar = (code: string, mods: KeyboardEventInit = {}) =>
  act(() => {
    document.dispatchEvent(new KeyboardEvent("keydown", { code, ...mods, bubbles: true, cancelable: true }));
  });

describe("shortcuts configuration", () => {
  beforeEach(() => {
    localStorage.clear();
    useAtalhos.setState({ atalhos: { microfone: "Ctrl+Shift+M", som: null, audio: "Ctrl+Shift+D" }, recusados: {}, capturando: false });
  });

  it("records the next key combination pressed", () => {
    render(<ConfiguracaoDeAtalhos />);
    fireEvent.click(screen.getByTestId("alterar-atalho-microfone"));
    expect(useAtalhos.getState().capturando).toBe(true);
    apertar("ShiftLeft", { shiftKey: true });
    apertar("KeyK", { altKey: true, shiftKey: true });
    expect(useAtalhos.getState().atalhos.microfone).toBe("Alt+Shift+K");
    expect(screen.getByTestId("atalho-microfone")).toHaveTextContent("Alt + Shift + K");
    expect(useAtalhos.getState().capturando).toBe(false);
  });

  it("accepts a key alone", () => {
    render(<ConfiguracaoDeAtalhos />);
    fireEvent.click(screen.getByTestId("alterar-atalho-audio"));
    apertar("KeyM");
    expect(useAtalhos.getState().atalhos.audio).toBe("M");
    expect(useAtalhos.getState().capturando).toBe(false);
  });

  it("Esc gives up without changing anything", () => {
    render(<ConfiguracaoDeAtalhos />);
    fireEvent.click(screen.getByTestId("alterar-atalho-microfone"));
    apertar("Escape");
    expect(useAtalhos.getState().atalhos.microfone).toBe("Ctrl+Shift+M");
    expect(useAtalhos.getState().capturando).toBe(false);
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
    useAtalhos.setState({ recusados: { microfone: "em uso por outro programa" } });
    render(<ConfiguracaoDeAtalhos />);
    expect(screen.getByRole("alert")).toHaveTextContent("em uso por outro programa");
  });
});
