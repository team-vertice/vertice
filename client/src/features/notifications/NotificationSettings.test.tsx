import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useAudio } from "@/stores/audio";
import { ConfiguracaoDeNotificacoes } from "./NotificationSettings";

describe("notification configuration", () => {
  beforeEach(() => {
    localStorage.clear();
    useAudio.setState({ notifications: true, notificationSound: true } as never);
  });

  it("turn notifications on and off", () => {
    render(<ConfiguracaoDeNotificacoes />);
    const caixa = screen.getByTestId("notificacoes");
    expect(caixa).toBeChecked();
    fireEvent.click(caixa);
    expect(useAudio.getState().notifications).toBe(false);
    fireEvent.click(caixa);
    expect(useAudio.getState().notifications).toBe(true);
  });

  it("only turn off the sound of notifications", () => {
    render(<ConfiguracaoDeNotificacoes />);
    fireEvent.click(screen.getByTestId("som-das-notificacoes"));
    expect(useAudio.getState().notificationSound).toBe(false);
    expect(useAudio.getState().notifications).toBe(true);
  });

  it("without notifications, the sound option is disabled", () => {
    useAudio.setState({ notifications: false } as never);
    render(<ConfiguracaoDeNotificacoes />);
    expect(screen.getByTestId("som-das-notificacoes")).toBeDisabled();
  });

  it("the choice is saved for next time", () => {
    render(<ConfiguracaoDeNotificacoes />);
    fireEvent.click(screen.getByTestId("notificacoes"));
    fireEvent.click(screen.getByTestId("som-das-notificacoes"));
    expect(localStorage.getItem("vertice-notificacoes")).toBe("0");
    expect(localStorage.getItem("vertice-som-das-notificacoes")).toBe("0");
  });
});
