import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAtalhos } from "@/stores/shortcuts";
import { useAtalhosDeTeclado } from "./useKeyboardShortcuts";

const apertar = (code: string, mods: KeyboardEventInit = {}) =>
  document.dispatchEvent(new KeyboardEvent("keydown", { code, ...mods, bubbles: true, cancelable: true }));

describe("atalhos no navegador", () => {
  beforeEach(() => {
    useAtalhos.setState({
      atalhos: { microfone: "Ctrl+Shift+M", som: "Alt+S", audio: "F9" },
      capturando: false,
    });
  });

  it("the right key combination performs the action", () => {
    const executar = vi.fn();
    renderHook(() => useAtalhosDeTeclado(executar, true));
    apertar("KeyM", { ctrlKey: true, shiftKey: true });
    apertar("KeyS", { altKey: true });
    apertar("F9");
    expect(executar.mock.calls).toEqual([["microfone"], ["som"], ["audio"]]);
  });

  it("the shortcut key continues with its function: it is not blocked", () => {
    const executar = vi.fn();
    renderHook(() => useAtalhosDeTeclado(executar, true));
    const event = new KeyboardEvent("keydown", { code: "F9", bubbles: true, cancelable: true });
    document.dispatchEvent(event);
    expect(executar).toHaveBeenCalledWith("audio");
    expect(event.defaultPrevented).toBe(false);
  });

  it("another key combination does nothing", () => {
    const executar = vi.fn();
    renderHook(() => useAtalhosDeTeclado(executar, true));
    apertar("KeyM", { ctrlKey: true });
    expect(executar).not.toHaveBeenCalled();
  });

  it("suspended while recording a new key combination, and without session", () => {
    const executar = vi.fn();
    const { rerender } = renderHook(({ ativo }) => useAtalhosDeTeclado(executar, ativo), {
      initialProps: { ativo: false },
    });
    apertar("F9");
    rerender({ ativo: true });
    act(() => useAtalhos.getState().definirCapturando(true));
    apertar("F9");
    expect(executar).not.toHaveBeenCalled();
  });
});

describe("atalhos no desktop", () => {
  afterEach(() => {
    delete (window as { vertice?: unknown }).vertice;
  });

  it("registers in the main process and executes what it prompts", async () => {
    let notify: (acao: string) => void = () => {};
    const definirAtalhos = vi.fn(async () => ({ recusados: { audio: "em uso por outro programa" } }));
    (window as { vertice?: unknown }).vertice = {
      desktop: true,
      definirAtalhos,
      aoAtalho: (f: (acao: string) => void) => ((notify = f), () => {}),
    };
    useAtalhos.setState({ atalhos: { microfone: "Ctrl+Shift+M", som: null, audio: "F9" }, capturando: false });
    const executar = vi.fn();
    renderHook(() => useAtalhosDeTeclado(executar, true));
    await act(async () => {});

    expect(definirAtalhos).toHaveBeenCalledWith({ microfone: "Ctrl+Shift+M", som: null, audio: "F9" });
    expect(useAtalhos.getState().recusados).toEqual({ audio: "em uso por outro programa" });
    notify("microfone");
    notify("som");
    notify("inventada");
    expect(executar.mock.calls).toEqual([["microfone"], ["som"]]);
    // On the desktop, the system listens; the page keyboard does not duplicate.
    apertar("F9");
    expect(executar).toHaveBeenCalledTimes(2);
  });
});
