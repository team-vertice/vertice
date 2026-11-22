import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useNotifications } from "@/stores/notifications";
import { SinoDeNotificacoes } from "./NotificationBell";

const item = (id: string, tipo: "atencao" | "mensagem" | "mencao") => ({
  id,
  tipo,
  titulo: "Bia",
  texto: tipo === "atencao" ? "Chamou sua atenção na sala Pátio." : "oi",
  sala: { code: "PATIO", name: "Pátio" },
  autorId: "peer-1",
  autorNome: "Bia",
  criadaEm: Date.now(),
  lida: false,
});

describe("SinoDeNotificacoes", () => {
  beforeEach(() => {
    useNotifications.setState({
      itens: [item("a", "atencao"), item("m", "mensagem")],
    });
  });

  it("shows the unread badge and opens the notification center", () => {
    render(<SinoDeNotificacoes />);
    expect(screen.getByTestId("nao-lidas-sino")).toHaveTextContent("2");
    fireEvent.click(screen.getByTestId("sino-notificacoes"));

    const painel = screen.getByTestId("painel-notificacoes");
    expect(painel).toBeTruthy();
    expect(screen.getByTestId("notificacao-a")).toHaveAttribute(
      "data-tipo",
      "atencao",
    );
    expect(screen.getByTestId("notificacao-a")).toHaveAttribute(
      "data-sala",
      "PATIO",
    );
    expect(screen.getByTestId("notificacao-a")).toHaveAttribute(
      "data-autor",
      "peer-1",
    );
    expect(screen.getByTestId("notificacao-a")).toHaveTextContent(
      "chamada de atenção",
    );
    expect(screen.queryByTestId("nao-lidas-sino")).toBeNull();
  });

  it("opens the room of the clicked notification", () => {
    const abrir = vi.fn();
    render(<SinoDeNotificacoes aoAbrir={abrir} />);
    fireEvent.click(screen.getByTestId("sino-notificacoes"));
    fireEvent.click(screen.getByTestId("notificacao-a"));
    expect(abrir).toHaveBeenCalledWith(
      expect.objectContaining({ tipo: "atencao", autorId: "peer-1" }),
    );
    expect(screen.queryByTestId("painel-notificacoes")).toBeNull();
  });

  it("clears all notifications", () => {
    render(<SinoDeNotificacoes />);
    fireEvent.click(screen.getByTestId("sino-notificacoes"));
    fireEvent.click(screen.getByTestId("limpar-notificacoes"));
    expect(screen.getByTestId("notificacoes-vazias")).toBeInTheDocument();
    expect(useNotifications.getState().itens).toEqual([]);
  });
});
