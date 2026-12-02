import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HandoffNotice, HandoffPrompt } from "./HandoffNotice";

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

  it("offers a real user-gesture link when the browser blocks the automatic one", () => {
    const onContinue = vi.fn();
    render(
      <HandoffPrompt
        href="vertice://join?server=https%3A%2F%2Fexample.com&sala=PATIO"
        onContinue={onContinue}
      />,
    );
    expect(screen.getByTestId("handoff-prompt")).toHaveTextContent(
      /Prefere entrar pelo Vértice instalado/,
    );
    const open = screen.getByTestId("handoff-open");
    expect(open.tagName).toBe("A");
    expect(open).toHaveAttribute(
      "href",
      "vertice://join?server=https%3A%2F%2Fexample.com&sala=PATIO",
    );
    fireEvent.click(screen.getByTestId("handoff-prompt-continue"));
    expect(onContinue).toHaveBeenCalledOnce();
  });
});
