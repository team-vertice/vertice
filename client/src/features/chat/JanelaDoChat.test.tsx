import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useChat } from "@/stores/chat";
import { JanelaDoChat } from "./JanelaDoChat";

vi.mock("@/lib/chat/cliente", () => ({
  fixar: vi.fn(),
  enviarTexto: vi.fn(),
  enviarArquivo: vi.fn(),
  carregarMaisAntigas: vi.fn(),
  fecharChat: vi.fn(),
  urlDoArquivo: (url: string) => url,
}));

/** Uma janela-filha de mentira: documento próprio, ouvintes e close(). */
function janelaFalsa() {
  const documento = document.implementation.createHTMLDocument("filha");
  const ouvintes = new Map<string, () => void>();
  return {
    document: documento,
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

describe("janela do chat destacado", () => {
  let filha: ReturnType<typeof janelaFalsa>;
  beforeEach(() => {
    filha = janelaFalsa();
    vi.spyOn(window, "open").mockReturnValue(filha as unknown as Window);
    useChat.getState().entrarNaSala("PATIO");
    useChat.getState().destacar();
  });
  afterEach(() => vi.restoreAllMocks());

  it("abre uma janela própria e desenha o chat nela, com os estilos do app", () => {
    const estilo = document.head.appendChild(document.createElement("style"));
    estilo.textContent = ".x{}";
    render(<JanelaDoChat />);
    expect(window.open).toHaveBeenCalledWith("", "vertice-chat", expect.any(String));
    expect(filha.document.querySelector('[data-testid="gaveta-do-chat"]')).toBeTruthy();
    expect(filha.document.head.querySelector("style")?.textContent).toBe(".x{}");
    estilo.remove();
  });

  it("fechar a janela devolve o chat para dentro do app", () => {
    render(<JanelaDoChat />);
    act(() => filha.disparar("pagehide"));
    expect(useChat.getState().destacado).toBe(false);
  });

  it("recolher pelo app fecha a janela", () => {
    render(<JanelaDoChat />);
    act(() => useChat.getState().recolher());
    expect(filha.close).toHaveBeenCalled();
  });

  it("janela bloqueada: o chat fica no app e um aviso explica", () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    render(<JanelaDoChat />);
    expect(useChat.getState().destacado).toBe(false);
    expect(useChat.getState().aviso).toMatch(/janela/);
  });
});
