import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useShortcuts } from "@/stores/shortcuts";
import { useKeyboardShortcuts } from "./useKeyboardShortcuts";

const press = (code: string, mods: KeyboardEventInit = {}) =>
  document.dispatchEvent(new KeyboardEvent("keydown", { code, ...mods, bubbles: true, cancelable: true }));

describe("browser shortcuts", () => {
  beforeEach(() => {
    useShortcuts.setState({
      shortcuts: { microfone: "Ctrl+Shift+M", som: "Alt+S", audio: "F9" },
      capturing: false,
    });
  });

  it("the right key combination performs the action", () => {
    const run = vi.fn();
    renderHook(() => useKeyboardShortcuts(run, true));
    press("KeyM", { ctrlKey: true, shiftKey: true });
    press("KeyS", { altKey: true });
    press("F9");
    expect(run.mock.calls).toEqual([["microfone"], ["som"], ["audio"]]);
  });

  it("the shortcut key continues with its function: it is not blocked", () => {
    const run = vi.fn();
    renderHook(() => useKeyboardShortcuts(run, true));
    const event = new KeyboardEvent("keydown", { code: "F9", bubbles: true, cancelable: true });
    document.dispatchEvent(event);
    expect(run).toHaveBeenCalledWith("audio");
    expect(event.defaultPrevented).toBe(false);
  });

  it("another key combination does nothing", () => {
    const run = vi.fn();
    renderHook(() => useKeyboardShortcuts(run, true));
    press("KeyM", { ctrlKey: true });
    expect(run).not.toHaveBeenCalled();
  });

  it("is suspended while recording a new key combination, and without session", () => {
    const run = vi.fn();
    const { rerender } = renderHook(({ active }) => useKeyboardShortcuts(run, active), {
      initialProps: { active: false },
    });
    press("F9");
    rerender({ active: true });
    act(() => useShortcuts.getState().setCapturing(true));
    press("F9");
    expect(run).not.toHaveBeenCalled();
  });
});

describe("desktop shortcuts", () => {
  afterEach(() => {
    delete (window as { vertice?: unknown }).vertice;
  });

  it("registers in the main process and executes what it prompts", async () => {
    let notify: (action: string) => void = () => {};
    const setShortcuts = vi.fn(async () => ({ recusados: { audio: "in use by another program" } }));
    (window as { vertice?: unknown }).vertice = {
      desktop: true,
      definirAtalhos: setShortcuts,
      aoAtalho: (f: (action: string) => void) => ((notify = f), () => {}),
    };
    useShortcuts.setState({ shortcuts: { microfone: "Ctrl+Shift+M", som: null, audio: "F9" }, capturing: false });
    const run = vi.fn();
    renderHook(() => useKeyboardShortcuts(run, true));
    await act(async () => {});

    expect(setShortcuts).toHaveBeenCalledWith({ microfone: "Ctrl+Shift+M", som: null, audio: "F9" });
    expect(useShortcuts.getState().rejected).toEqual({ audio: "in use by another program" });
    notify("microfone");
    notify("som");
    notify("inventada");
    expect(run.mock.calls).toEqual([["microfone"], ["som"]]);
    // On the desktop, the system listens; the page keyboard does not duplicate.
    press("F9");
    expect(run).toHaveBeenCalledTimes(2);
  });
});
