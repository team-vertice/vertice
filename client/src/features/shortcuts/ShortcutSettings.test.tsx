import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useShortcuts } from "@/stores/shortcuts";
import { ShortcutSettings } from "./ShortcutSettings";

const press = (code: string, mods: KeyboardEventInit = {}) =>
  act(() => {
    document.dispatchEvent(new KeyboardEvent("keydown", { code, ...mods, bubbles: true, cancelable: true }));
  });

describe("shortcuts configuration", () => {
  beforeEach(() => {
    localStorage.clear();
    useShortcuts.setState({ shortcuts: { microfone: "Ctrl+Shift+M", som: null, audio: "Ctrl+Shift+D" }, rejected: {}, capturing: false });
  });

  it("records the next key combination pressed", () => {
    render(<ShortcutSettings />);
    fireEvent.click(screen.getByTestId("change-shortcut-microfone"));
    expect(useShortcuts.getState().capturing).toBe(true);
    press("ShiftLeft", { shiftKey: true });
    press("KeyK", { altKey: true, shiftKey: true });
    expect(useShortcuts.getState().shortcuts.microfone).toBe("Alt+Shift+K");
    expect(screen.getByTestId("shortcut-microfone")).toHaveTextContent("Alt + Shift + K");
    expect(useShortcuts.getState().capturing).toBe(false);
  });

  it("accepts a key alone", () => {
    render(<ShortcutSettings />);
    fireEvent.click(screen.getByTestId("change-shortcut-audio"));
    press("KeyM");
    expect(useShortcuts.getState().shortcuts.audio).toBe("M");
    expect(useShortcuts.getState().capturing).toBe(false);
  });

  it("Esc gives up without changing anything", () => {
    render(<ShortcutSettings />);
    fireEvent.click(screen.getByTestId("change-shortcut-microfone"));
    press("Escape");
    expect(useShortcuts.getState().shortcuts.microfone).toBe("Ctrl+Shift+M");
    expect(useShortcuts.getState().capturing).toBe(false);
  });

  it("shows the three actions, and the sound starts without a key", () => {
    render(<ShortcutSettings />);
    const labels = [...document.querySelectorAll(".hotkey-label")].map((label) => label.firstChild?.textContent?.trim());
    expect(labels).toEqual(["Mudo", "Surdo", "Ambos"]);
    expect(screen.getByTestId("shortcut-som")).toHaveTextContent("sem atalho");
  });

  it("removing leaves the action without a shortcut", () => {
    render(<ShortcutSettings />);
    fireEvent.click(screen.getByTestId("remove-shortcut-audio"));
    expect(screen.getByTestId("shortcut-audio")).toHaveTextContent("sem atalho");
  });

  it("shows when the system refused a shortcut", () => {
    useShortcuts.setState({ rejected: { microfone: "in use by another program" } });
    render(<ShortcutSettings />);
    expect(screen.getByRole("alert")).toHaveTextContent(/em uso por outro programa|in use by another program/);
  });

  it("shows the device-wide map loaded from the main process", () => {
    useShortcuts.getState().hydrate({
      microfone: "F8",
      som: "Alt+S",
      audio: null,
    });
    render(<ShortcutSettings />);
    expect(screen.getByTestId("shortcut-microfone")).toHaveTextContent("F8");
    expect(screen.getByTestId("shortcut-som")).toHaveTextContent("Alt + S");
    expect(screen.getByTestId("shortcut-audio")).toHaveTextContent(
      /sem atalho|no shortcut/i,
    );
  });
});
