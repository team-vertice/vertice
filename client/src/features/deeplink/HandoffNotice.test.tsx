import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HandoffNotice } from "./HandoffNotice";

describe("HandoffNotice", () => {
  it("tells the person to continue in the installed app", () => {
    render(<HandoffNotice onContinue={() => {}} />);
    expect(screen.getByTestId("handoff-notice")).toHaveTextContent(
      /Siga para o Vértice instalado em sua máquina/,
    );
  });

  it("lets the person continue in the browser", () => {
    const onContinue = vi.fn();
    render(<HandoffNotice onContinue={onContinue} />);
    fireEvent.click(screen.getByTestId("handoff-continue"));
    expect(onContinue).toHaveBeenCalledOnce();
  });
});
