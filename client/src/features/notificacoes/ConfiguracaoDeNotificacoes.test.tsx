import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useAudio } from "@/stores/audio";
import { ConfiguracaoDeNotificacoes } from "./ConfiguracaoDeNotificacoes";

describe("configuração de notificações", () => {
  beforeEach(() => {
    localStorage.clear();
    useAudio.setState({ notificacoes: true, somDasNotificacoes: true } as never);
  });

  it("liga e desliga as notificações", () => {
    render(<ConfiguracaoDeNotificacoes />);
    const caixa = screen.getByTestId("notificacoes");
    expect(caixa).toBeChecked();
    fireEvent.click(caixa);
    expect(useAudio.getState().notificacoes).toBe(false);
    fireEvent.click(caixa);
    expect(useAudio.getState().notificacoes).toBe(true);
  });

  it("desliga só o som das notificações", () => {
    render(<ConfiguracaoDeNotificacoes />);
    fireEvent.click(screen.getByTestId("som-das-notificacoes"));
    expect(useAudio.getState().somDasNotificacoes).toBe(false);
    expect(useAudio.getState().notificacoes).toBe(true);
  });

  it("sem notificações, a opção do som fica desabilitada", () => {
    useAudio.setState({ notificacoes: false } as never);
    render(<ConfiguracaoDeNotificacoes />);
    expect(screen.getByTestId("som-das-notificacoes")).toBeDisabled();
  });

  it("a escolha fica guardada para a próxima vez", () => {
    render(<ConfiguracaoDeNotificacoes />);
    fireEvent.click(screen.getByTestId("notificacoes"));
    fireEvent.click(screen.getByTestId("som-das-notificacoes"));
    expect(localStorage.getItem("vertice-notificacoes")).toBe("0");
    expect(localStorage.getItem("vertice-som-das-notificacoes")).toBe("0");
  });
});
