import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAtalhos } from "@/stores/atalhos";
import { useAtalhosDeTeclado } from "./useAtalhosDeTeclado";

const apertar = (code: string, mods: KeyboardEventInit = {}) =>
  document.dispatchEvent(new KeyboardEvent("keydown", { code, ...mods, bubbles: true, cancelable: true }));

describe("atalhos no navegador", () => {
  beforeEach(() => {
    useAtalhos.setState({
      atalhos: { microfone: "Ctrl+Shift+M", som: "Alt+S", audio: "F9" },
      capturando: false,
    });
  });

  it("a combinação certa executa a ação", () => {
    const executar = vi.fn();
    renderHook(() => useAtalhosDeTeclado(executar, true));
    apertar("KeyM", { ctrlKey: true, shiftKey: true });
    apertar("KeyS", { altKey: true });
    apertar("F9");
    expect(executar.mock.calls).toEqual([["microfone"], ["som"], ["audio"]]);
  });

  it("a tecla do atalho continua com a função dela: não é bloqueada", () => {
    const executar = vi.fn();
    renderHook(() => useAtalhosDeTeclado(executar, true));
    const evento = new KeyboardEvent("keydown", { code: "F9", bubbles: true, cancelable: true });
    document.dispatchEvent(evento);
    expect(executar).toHaveBeenCalledWith("audio");
    expect(evento.defaultPrevented).toBe(false);
  });

  it("outra combinação não faz nada", () => {
    const executar = vi.fn();
    renderHook(() => useAtalhosDeTeclado(executar, true));
    apertar("KeyM", { ctrlKey: true });
    expect(executar).not.toHaveBeenCalled();
  });

  it("suspenso enquanto se grava uma combinação nova, e sem sessão", () => {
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

  it("registra no processo principal e executa o que ele avisar", async () => {
    let avisar: (acao: string) => void = () => {};
    const definirAtalhos = vi.fn(async () => ({ recusados: { audio: "em uso por outro programa" } }));
    (window as { vertice?: unknown }).vertice = {
      desktop: true,
      definirAtalhos,
      aoAtalho: (f: (acao: string) => void) => ((avisar = f), () => {}),
    };
    useAtalhos.setState({ atalhos: { microfone: "Ctrl+Shift+M", som: null, audio: "F9" }, capturando: false });
    const executar = vi.fn();
    renderHook(() => useAtalhosDeTeclado(executar, true));
    await act(async () => {});

    expect(definirAtalhos).toHaveBeenCalledWith({ microfone: "Ctrl+Shift+M", som: null, audio: "F9" });
    expect(useAtalhos.getState().recusados).toEqual({ audio: "em uso por outro programa" });
    avisar("microfone");
    avisar("som");
    avisar("inventada");
    expect(executar.mock.calls).toEqual([["microfone"], ["som"]]);
    // On the desktop, the system listens; the page keyboard does not duplicate.
    apertar("F9");
    expect(executar).toHaveBeenCalledTimes(2);
  });
});
