import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "./Modal";

describe("Modal", () => {
  it("fecha com Esc", () => {
    const aoFechar = vi.fn();
    render(
      <Modal titulo="Ajustes" aberto aoFechar={aoFechar}>
        conteúdo
      </Modal>,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(aoFechar).toHaveBeenCalledOnce();
  });

  it("fecha ao clicar fora, mas não ao clicar dentro", () => {
    const aoFechar = vi.fn();
    render(
      <Modal titulo="Ajustes" aberto aoFechar={aoFechar} testId="caixa">
        conteúdo
      </Modal>,
    );
    fireEvent.pointerDown(screen.getByTestId("caixa"));
    expect(aoFechar).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByTestId("caixa").parentElement!);
    expect(aoFechar).toHaveBeenCalledOnce();
  });

  it("é anunciado como diálogo para leitores de tela", () => {
    render(
      <Modal titulo="Ajustes" aberto aoFechar={() => {}}>
        conteúdo
      </Modal>,
    );
    expect(screen.getByRole("dialog", { name: "Ajustes" })).toBeInTheDocument();
  });
});
