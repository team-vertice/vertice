import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BotButton, TextButton } from "@/types/domain";
import { BotButtons } from "./BotButtons";

const triggerBotButton = vi.fn();
vi.mock("@/lib/runtime", () => ({ triggerBotButton: (...args: unknown[]) => triggerBotButton(...args) }));

const SVG = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';

const icon = (extra: Record<string, unknown> = {}): BotButton => ({
  action: "tocar",
  Icone: SVG,
  actionText: "Tocar",
  ...extra,
});

const withText = (): TextButton => ({
  texto: "[a1] texto exemplo que vai dentro [a2] de um pop [a3]",
  actions: {
    a1: { action: "pedir", Icone: SVG, actionText: "Pedir" },
    a2: { action: "fechar", actionText: "Fechar" },
    a3: { action: "abrir", actionText: "Abrir" },
  },
});

const setup = (buttons: BotButton[]) =>
  render(<BotButtons botId="abc" name="Radio" buttons={buttons} />);

describe("BotButtons", () => {
  it("draws the icon button and triggers the action on click", () => {
    triggerBotButton.mockClear();
    const { container } = setup([icon()]);
    const button = screen.getByTestId("botao-tocar");
    expect(button.querySelector("svg")).not.toBeNull();
    expect(button.textContent).toBe(""); // just icon, no text
    expect(button).toHaveAttribute("aria-label", "Tocar — Radio");

    fireEvent.click(button);
    expect(triggerBotButton).toHaveBeenCalledWith("abc", "tocar");
    expect(container.querySelector(".participant-buttons")).not.toBeNull();
  });

  it("text item shows the text on the card, without triggering anything", () => {
    triggerBotButton.mockClear();
    setup([withText()]);
    const row = screen.getByTestId("botao-texto-0");
    expect(row.textContent).toContain("texto exemplo que vai dentro");
    // On the card, the badge appears through the action label (it is the popup clue).
    expect(row.textContent).toContain("Pedir");

    fireEvent.click(row);
    expect(triggerBotButton).not.toHaveBeenCalled();
    expect(screen.getByTestId("botoes-do-bot")).toBeTruthy();
  });

  it("the popup repeats the text with the marks exchanged by the buttons", () => {
    setup([withText()]);
    fireEvent.click(screen.getByTestId("botao-texto-0"));

    const popup = screen.getByTestId("botoes-do-bot");
    expect(popup.textContent).toContain("texto exemplo que vai dentro");
    expect(popup.textContent).toContain("de um pop");
    expect(popup.textContent).not.toContain("[a1]");
    expect(screen.getByTestId("botao-pedir")).toBeTruthy();
    expect(screen.getByTestId("botao-fechar")).toBeTruthy();
    expect(screen.getByTestId("botao-abrir")).toBeTruthy();
  });

  it("each popup button triggers its key action and closes", () => {
    triggerBotButton.mockClear();
    setup([withText()]);
    fireEvent.click(screen.getByTestId("botao-texto-0"));

    fireEvent.click(screen.getByTestId("botao-fechar"));
    expect(triggerBotButton).toHaveBeenCalledWith("abc", "fechar");
    expect(screen.queryByTestId("botoes-do-bot")).toBeNull();
  });

  it("Esc closes the popup", () => {
    setup([withText()]);
    fireEvent.click(screen.getByTestId("botao-texto-0"));
    expect(screen.getByTestId("botoes-do-bot")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("botoes-do-bot")).toBeNull();
  });

  it("icon and/or label change the display of the text on the card", () => {
    const actions = { a1: { action: "pedir", actionText: "Pedir" } };
    const { rerender } = setup([{ texto: "[a1] oi", actions: actions, Icone: SVG }]);
    // Icon only: round button, no visible text.
    let button = screen.getByTestId("botao-texto-0");
    expect(button.className).toContain("participant-button");
    expect(button.className).not.toContain("participant-button-text");
    expect(button.querySelector("svg")).not.toBeNull();
    expect(button.textContent).toBe("");

    // Icon + label: pill with both.
    rerender(
      <BotButtons
        botId="abc"
        name="Radio"
        buttons={[{ texto: "[a1] oi", actions: actions, Icone: SVG, label: "Pedir música" }]}
      />,
    );
    button = screen.getByTestId("botao-texto-0");
    expect(button.className).toContain("participant-button-label");
    expect(button.textContent).toBe("Pedir música");
    expect(button.querySelector("svg")).not.toBeNull();

    // Only label: pill without icon.
    rerender(
      <BotButtons
        botId="abc"
        name="Radio"
        buttons={[{ texto: "[a1] oi", actions: actions, label: "Só rótulo" }]}
      />,
    );
    button = screen.getByTestId("botao-texto-0");
    expect(button.textContent).toBe("Só rótulo");
    expect(button.querySelector("svg")).toBeNull();

    // No icon and no label: returns to the text line.
    rerender(<BotButtons botId="abc" name="Radio" buttons={[{ texto: "[a1] oi", actions: actions }]} />);
    expect(screen.getByTestId("botao-texto-0").className).toContain("participant-button-text");
  });

  it("the icon/label button also opens the popup", () => {
    setup([
      {
        texto: "[a1] oi",
        actions: { a1: { action: "pedir", actionText: "Pedir" } },
        Icone: SVG,
        label: "Pedir música",
      },
    ]);
    fireEvent.click(screen.getByTestId("botao-texto-0"));
    expect(screen.getByTestId("botoes-do-bot")).toBeTruthy();
    expect(screen.getByTestId("botao-pedir")).toBeTruthy();
  });

  it("long text is not cut off in the popup", () => {
    const body = "linha de texto ".repeat(300); // ~4500 caracteres
    setup([
      {
        texto: `[a1] ${body} fim`,
        actions: { a1: { action: "pedir", actionText: "Pedir" } },
      },
    ]);
    fireEvent.click(screen.getByTestId("botao-texto-0"));
    const popup = screen.getByTestId("botoes-do-bot");
    expect(popup.textContent).toContain("fim");
    expect(popup.textContent?.length).toBeGreaterThan(4000);
  });

  it("key without action on map continues text", () => {
    setup([
      {
        texto: "[a1] é botão, [sumiu] não",
        actions: { a1: { action: "um", actionText: "Um" } },
      },
    ]);
    fireEvent.click(screen.getByTestId("botao-texto-0"));
    const popup = screen.getByTestId("botoes-do-bot");
    expect(popup.textContent).toContain("[sumiu]");
    expect(screen.getByTestId("botao-um")).toBeTruthy();
  });

  it("the bot's SVG is sanitized before drawing", () => {
    const { container } = setup([
      icon({ Icone: '<svg onload="alert(1)"><script>alert(2)</script><path d="M0 0h1"/></svg>' }),
    ]);
    expect(container.querySelector("script")).toBeNull();
    expect(screen.getByTestId("botao-tocar").innerHTML).not.toContain("onload");
    expect(container.querySelector("path")).not.toBeNull();
  });

  it("applies the allowed styles and ignores the rest", () => {
    setup([icon({ styles: "background:#1f2937;position:fixed" })]);
    const button = screen.getByTestId("botao-tocar") as HTMLElement;
    expect(button.style.background).toContain("31, 41, 55");
    expect(button.style.position).toBe("");
  });

  it("the carousel fades only the side that is hiding buttons", async () => {
    const { container } = setup([icon(), icon({ action: "parar" })]);
    const row = container.querySelector(".participant-buttons") as HTMLElement;
    Object.defineProperty(row, "scrollWidth", { value: 300, configurable: true });
    Object.defineProperty(row, "clientWidth", { value: 100, configurable: true });
    Object.defineProperty(row, "scrollLeft", {
      value: 0,
      writable: true,
      configurable: true,
    });

    const previous = container.querySelector(
      ".participant-buttons-arrow.anterior",
    ) as HTMLButtonElement;
    const next = container.querySelector(
      ".participant-buttons-arrow.proximo",
    ) as HTMLButtonElement;
    expect(previous.disabled).toBe(true);
    expect(next.disabled).toBe(true);

    fireEvent.scroll(row);
    await waitFor(() => expect(row.className).toContain("tem-proximo"));
    expect(row.className).not.toContain("tem-anterior");
    expect(previous.disabled).toBe(true);
    expect(next.disabled).toBe(false);

    row.scrollLeft = 150;
    fireEvent.scroll(row);
    await waitFor(() => expect(row.className).toContain("tem-anterior"));
    expect(row.className).toContain("tem-proximo");
    expect(previous.disabled).toBe(false);
    expect(next.disabled).toBe(false);

    row.scrollLeft = 200;
    fireEvent.scroll(row);
    await waitFor(() => expect(row.className).not.toContain("tem-proximo"));
    expect(row.className).toContain("tem-anterior");
    expect(previous.disabled).toBe(false);
    expect(next.disabled).toBe(true);
  });

  it("no buttons, no drawing", () => {
    const { container } = setup([]);
    expect(container.querySelector(".participant-buttons")).toBeNull();
  });
});
