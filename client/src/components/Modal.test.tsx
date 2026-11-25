import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "./Modal";

describe("Modal", () => {
  it("close with Esc", () => {
    const onClose = vi.fn();
    render(
      <Modal title="Settings" open onClose={onClose}>
        content
      </Modal>,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes when clicking outside, but not when clicking inside", () => {
    const onClose = vi.fn();
    render(
      <Modal title="Settings" open onClose={onClose} testId="box">
        content
      </Modal>,
    );
    fireEvent.pointerDown(screen.getByTestId("box"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByTestId("box").parentElement!);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("advertised as dialogue for screen readers", () => {
    render(
      <Modal title="Settings" open onClose={() => {}}>
        content
      </Modal>,
    );
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeInTheDocument();
  });
});
