import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Aviso } from "./Notice";

describe("Aviso", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("não ocupa espaço quando não há mensagem", () => {
    render(<Aviso mensagem={null} aoExpirar={() => {}} />);
    expect(screen.queryByTestId("aviso")).not.toBeInTheDocument();
  });

  it("usa a caixa flutuante da folha de estilo, e não texto solto", () => {
    render(<Aviso mensagem="Tela compartilhada." aoExpirar={() => {}} />);
    expect(screen.getByTestId("aviso").className).toContain("toast");
    expect(screen.getByTestId("aviso").className).toContain("visible");
  });

  it("avisa que expirou depois da duração combinada", () => {
    const aoExpirar = vi.fn();
    render(<Aviso mensagem="Tela compartilhada." aoExpirar={aoExpirar} duracao={3000} />);
    expect(screen.getByTestId("aviso")).toHaveTextContent("Tela compartilhada.");
    vi.advanceTimersByTime(2999);
    expect(aoExpirar).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(aoExpirar).toHaveBeenCalledOnce();
  });
});
