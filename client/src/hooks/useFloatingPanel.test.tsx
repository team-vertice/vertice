import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useFloatingPanel } from "./useFloatingPanel";

function Panel({ anchor, onClose }: { anchor: DOMRect | null; onClose: () => void }) {
  const { panel, style } = useFloatingPanel<HTMLDivElement>(anchor, onClose);
  if (!anchor) return null;
  return (
    <div ref={panel} style={style} data-testid="panel">
      <button type="button">inside</button>
    </div>
  );
}

// The button that opened the panel occupies this rectangle on the screen.
const anchor = new DOMRect(100, 100, 40, 40);

describe("floating panel", () => {
  it("closes when clicking outside", () => {
    const onClose = vi.fn();
    render(<Panel anchor={anchor} onClose={onClose} />);
    fireEvent.pointerDown(document.body, { clientX: 500, clientY: 500 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not close when clicking inside", () => {
    const onClose = vi.fn();
    render(<Panel anchor={anchor} onClose={onClose} />);
    fireEvent.pointerDown(screen.getByText("inside"), { clientX: 500, clientY: 500 });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("let the source button toggle alone", () => {
    // Closing here and clicking the reopen button would make the panel never close for it.
    const onClose = vi.fn();
    render(<Panel anchor={anchor} onClose={onClose} />);
    fireEvent.pointerDown(document.body, { clientX: 120, clientY: 120 });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closed, doesn't hear anything", () => {
    const onClose = vi.fn();
    render(<Panel anchor={null} onClose={onClose} />);
    fireEvent.pointerDown(document.body, { clientX: 500, clientY: 500 });
    expect(onClose).not.toHaveBeenCalled();
  });
});
