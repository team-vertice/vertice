import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { usePainelFlutuante } from "./usePainelFlutuante";

function Painel({ ancora, aoFechar }: { ancora: DOMRect | null; aoFechar: () => void }) {
  const { painel, estilo } = usePainelFlutuante<HTMLDivElement>(ancora, aoFechar);
  if (!ancora) return null;
  return (
    <div ref={painel} style={estilo} data-testid="painel">
      <button type="button">dentro</button>
    </div>
  );
}

// The button that opened the panel occupies this rectangle on the screen.
const ancora = new DOMRect(100, 100, 40, 40);

describe("painel flutuante", () => {
  it("fecha ao clicar fora", () => {
    const aoFechar = vi.fn();
    render(<Painel ancora={ancora} aoFechar={aoFechar} />);
    fireEvent.pointerDown(document.body, { clientX: 500, clientY: 500 });
    expect(aoFechar).toHaveBeenCalledTimes(1);
  });

  it("não fecha ao clicar dentro", () => {
    const aoFechar = vi.fn();
    render(<Painel ancora={ancora} aoFechar={aoFechar} />);
    fireEvent.pointerDown(screen.getByText("dentro"), { clientX: 500, clientY: 500 });
    expect(aoFechar).not.toHaveBeenCalled();
  });

  it("deixa o botão de origem alternar sozinho", () => {
    // Closing here and clicking the reopen button would make the panel never close for it.
    const aoFechar = vi.fn();
    render(<Painel ancora={ancora} aoFechar={aoFechar} />);
    fireEvent.pointerDown(document.body, { clientX: 120, clientY: 120 });
    expect(aoFechar).not.toHaveBeenCalled();
  });

  it("fechado, não escuta nada", () => {
    const aoFechar = vi.fn();
    render(<Painel ancora={null} aoFechar={aoFechar} />);
    fireEvent.pointerDown(document.body, { clientX: 500, clientY: 500 });
    expect(aoFechar).not.toHaveBeenCalled();
  });
});
