import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useChat } from "@/stores/chat";
import { JanelaDoChat } from "./ChatWindow";

vi.mock("@/lib/chat/client", () => ({
  pin: vi.fn(),
  sendText: vi.fn(),
  uploadFile: vi.fn(),
  loadOlder: vi.fn(),
  closeChat: vi.fn(),
  fileUrl: (url: string) => url,
}));

/**
 * A false child window: own document, listeners and close().
 */
function janelaFalsa() {
  const doc = document.implementation.createHTMLDocument("filha");
  const ouvintes = new Map<string, () => void>();
  return {
    document: doc,
    closed: false,
    close: vi.fn(function (this: { closed: boolean }) {
      this.closed = true;
    }),
    focus: vi.fn(),
    addEventListener: (tipo: string, f: () => void) => ouvintes.set(tipo, f),
    removeEventListener: (tipo: string) => ouvintes.delete(tipo),
    disparar: (tipo: string) => ouvintes.get(tipo)?.(),
  };
}

describe("chat window highlighted", () => {
  let filha: ReturnType<typeof janelaFalsa>;
  beforeEach(() => {
    filha = janelaFalsa();
    vi.spyOn(window, "open").mockReturnValue(filha as unknown as Window);
    useChat.getState().entrarNaSala("PATIO");
    useChat.getState().destacar();
  });
  afterEach(() => vi.restoreAllMocks());

  it("opens its own window and draws the chat in it, using the app's styles", () => {
    const style = document.head.appendChild(document.createElement("style"));
    style.textContent = ".x{}";
    render(<JanelaDoChat />);
    expect(window.open).toHaveBeenCalledWith("", "vertice-chat", expect.any(String));
    expect(filha.document.querySelector('[data-testid="gaveta-do-chat"]')).toBeTruthy();
    expect(filha.document.head.querySelector("style")?.textContent).toBe(".x{}");
    style.remove();
  });

  it("closing the window returns the chat to the app", () => {
    render(<JanelaDoChat />);
    act(() => filha.disparar("pagehide"));
    expect(useChat.getState().destacado).toBe(false);
  });

  it("collect via the app closes the window", () => {
    render(<JanelaDoChat />);
    act(() => useChat.getState().recolher());
    expect(filha.close).toHaveBeenCalled();
  });

  it("window blocked: the chat remains in the app and a notice explains", () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    render(<JanelaDoChat />);
    expect(useChat.getState().destacado).toBe(false);
    expect(useChat.getState().aviso).toMatch(/janela/);
  });
});
