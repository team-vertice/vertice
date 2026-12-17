import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAudio } from "@/stores/audio";
import { NotificationSettings } from "./NotificationSettings";

describe("notification configuration", () => {
  beforeEach(() => {
    localStorage.clear();
    useAudio.setState({ notifications: true, notificationSound: true } as never);
  });

  afterEach(() => {
    delete (window as { vertice?: unknown }).vertice;
  });

  it("turn notifications on and off", () => {
    render(<NotificationSettings />);
    const box = screen.getByTestId("notifications");
    expect(box).toBeChecked();
    fireEvent.click(box);
    expect(useAudio.getState().notifications).toBe(false);
    fireEvent.click(box);
    expect(useAudio.getState().notifications).toBe(true);
  });

  it("only turn off the sound of notifications", () => {
    render(<NotificationSettings />);
    fireEvent.click(screen.getByTestId("notification-sound"));
    expect(useAudio.getState().notificationSound).toBe(false);
    expect(useAudio.getState().notifications).toBe(true);
  });

  it("without notifications, the sound option is disabled", () => {
    useAudio.setState({ notifications: false } as never);
    render(<NotificationSettings />);
    expect(screen.getByTestId("notification-sound")).toBeDisabled();
  });

  it("the choice is saved for next time", () => {
    render(<NotificationSettings />);
    fireEvent.click(screen.getByTestId("notifications"));
    fireEvent.click(screen.getByTestId("notification-sound"));
    expect(localStorage.getItem("vertice-notificacoes")).toBe("0");
    expect(localStorage.getItem("vertice-som-das-notificacoes")).toBe("0");
  });

  it("on desktop the choice is saved device-wide", () => {
    const save = vi.fn(async () => ({}));
    (window as { vertice?: unknown }).vertice = {
      desktop: true,
      salvarPreferencias: save,
    };
    render(<NotificationSettings />);
    fireEvent.click(screen.getByTestId("notifications"));
    fireEvent.click(screen.getByTestId("notification-sound"));
    expect(save).toHaveBeenCalledWith({ notifications: false });
    expect(save).toHaveBeenCalledWith({ notificationSound: false });
  });
});
