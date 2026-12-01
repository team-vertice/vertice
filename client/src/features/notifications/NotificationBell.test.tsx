import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useNotifications } from "@/stores/notifications";
import { NotificationBell } from "./NotificationBell";

const item = (id: string, type: "attention" | "message" | "mention") => ({
  id,
  type,
  title: "Bia",
  body: type === "attention" ? "Called your attention in room Pátio." : "hi",
  room: { code: "PATIO", name: "Pátio" },
  authorId: "peer-1",
  authorName: "Bia",
  createdAt: Date.now(),
  read: false,
});

describe("NotificationBell", () => {
  beforeEach(() => {
    useNotifications.setState({
      items: [item("a", "attention"), item("m", "message")],
    });
  });

  it("shows the unread badge and opens the notification center", () => {
    render(<NotificationBell />);
    expect(screen.getByTestId("notification-unread")).toHaveTextContent("2");
    fireEvent.click(screen.getByTestId("notification-bell"));

    const panel = screen.getByTestId("notifications-panel");
    expect(panel).toBeTruthy();
    expect(screen.getByTestId("notification-a")).toHaveAttribute(
      "data-type",
      "attention",
    );
    expect(screen.getByTestId("notification-a")).toHaveAttribute(
      "data-room",
      "PATIO",
    );
    expect(screen.getByTestId("notification-a")).toHaveAttribute(
      "data-author",
      "peer-1",
    );
    expect(screen.getByTestId("notification-a")).toHaveTextContent(
      "chamada de atenção",
    );
    expect(screen.queryByTestId("notification-unread")).toBeNull();
  });

  it("opens the room of the clicked notification", () => {
    const open = vi.fn();
    render(<NotificationBell onOpen={open} />);
    fireEvent.click(screen.getByTestId("notification-bell"));
    fireEvent.click(screen.getByTestId("notification-a"));
    expect(open).toHaveBeenCalledWith(
      expect.objectContaining({ type: "attention", authorId: "peer-1" }),
    );
    expect(screen.queryByTestId("notifications-panel")).toBeNull();
  });

  it("clears all notifications", () => {
    render(<NotificationBell />);
    fireEvent.click(screen.getByTestId("notification-bell"));
    fireEvent.click(screen.getByTestId("clear-notifications"));
    expect(screen.getByTestId("notifications-empty")).toBeInTheDocument();
    expect(useNotifications.getState().items).toEqual([]);
  });
});
