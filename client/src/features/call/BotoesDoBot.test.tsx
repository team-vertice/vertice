import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BotaoDeBot, BotaoDeTexto } from "@/types/domain";
import { BotoesDoBot } from "./BotoesDoBot";

const acionarBotao = vi.fn();
vi.mock("@/lib/runtime", () => ({ acionarBotao: (...args: unknown[]) => acionarBotao(...args) }));

const SVG = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';

const icone = (extra: Record<string, unknown> = {}): BotaoDeBot => ({
  action: "tocar",
  Icone: SVG,
  actionText: "Tocar",
  ...extra,
});

const comTexto = (): BotaoDeTexto => ({
  texto: "[a1] texto exemplo que vai dentro [a2] de um pop [a3]",
  actions: {
    a1: { action: "pedir", Icone: SVG, actionText: "Pedir" },
    a2: { action: "fechar", actionText: "Fechar" },
    a3: { action: "abrir", actionText: "Abrir" },
  },
});

const montar = (botoes: BotaoDeBot[]) =>
  render(<BotoesDoBot botId="abc" nome="Radio" botoes={botoes} />);

describe("BotoesDoBot", () => {
  it("desenha o botão de ícone e dispara a ação no clique", () => {
    acionarBotao.mockClear();
    const { container } = montar([icone()]);
    const botao = screen.getByTestId("botao-tocar");
    expect(botao.querySelector("svg")).not.toBeNull();
    expect(botao.textContent).toBe(""); // just icon, no text
    expect(botao).toHaveAttribute("aria-label", "Tocar — Radio");

    fireEvent.click(botao);
    expect(acionarBotao).toHaveBeenCalledWith("abc", "tocar");
    expect(container.querySelector(".participant-botoes")).not.toBeNull();
  });

  it("o item de texto mostra o texto no card, sem disparar nada", () => {
    acionarBotao.mockClear();
    montar([comTexto()]);
    const linha = screen.getByTestId("botao-texto-0");
    expect(linha.textContent).toContain("texto exemplo que vai dentro");
    // On the card, the brand appears through the action label (it is the popup clue).
    expect(linha.textContent).toContain("Pedir");

    fireEvent.click(linha);
    expect(acionarBotao).not.toHaveBeenCalled();
    expect(screen.getByTestId("botoes-do-bot")).toBeTruthy();
  });

  it("o popup repete o texto com as marcas trocadas pelos botões", () => {
    montar([comTexto()]);
    fireEvent.click(screen.getByTestId("botao-texto-0"));

    const popup = screen.getByTestId("botoes-do-bot");
    expect(popup.textContent).toContain("texto exemplo que vai dentro");
    expect(popup.textContent).toContain("de um pop");
    expect(popup.textContent).not.toContain("[a1]");
    expect(screen.getByTestId("botao-pedir")).toBeTruthy();
    expect(screen.getByTestId("botao-fechar")).toBeTruthy();
    expect(screen.getByTestId("botao-abrir")).toBeTruthy();
  });

  it("cada botão do popup dispara a ação da sua chave e fecha", () => {
    acionarBotao.mockClear();
    montar([comTexto()]);
    fireEvent.click(screen.getByTestId("botao-texto-0"));

    fireEvent.click(screen.getByTestId("botao-fechar"));
    expect(acionarBotao).toHaveBeenCalledWith("abc", "fechar");
    expect(screen.queryByTestId("botoes-do-bot")).toBeNull();
  });

  it("Esc fecha o popup", () => {
    montar([comTexto()]);
    fireEvent.click(screen.getByTestId("botao-texto-0"));
    expect(screen.getByTestId("botoes-do-bot")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("botoes-do-bot")).toBeNull();
  });

  it("ícone e/ou label trocam a exibição do texto no card", () => {
    const acoes = { a1: { action: "pedir", actionText: "Pedir" } };
    const { rerender } = montar([{ texto: "[a1] oi", actions: acoes, Icone: SVG }]);
    // Icon only: round button, no visible text.
    let botao = screen.getByTestId("botao-texto-0");
    expect(botao.className).toContain("participant-botao");
    expect(botao.className).not.toContain("participant-botao-texto");
    expect(botao.querySelector("svg")).not.toBeNull();
    expect(botao.textContent).toBe("");

    // Icon + label: pill with both.
    rerender(
      <BotoesDoBot
        botId="abc"
        nome="Radio"
        botoes={[{ texto: "[a1] oi", actions: acoes, Icone: SVG, label: "Pedir música" }]}
      />,
    );
    botao = screen.getByTestId("botao-texto-0");
    expect(botao.className).toContain("participant-botao-rotulo");
    expect(botao.textContent).toBe("Pedir música");
    expect(botao.querySelector("svg")).not.toBeNull();

    // Only label: pill without icon.
    rerender(
      <BotoesDoBot
        botId="abc"
        nome="Radio"
        botoes={[{ texto: "[a1] oi", actions: acoes, label: "Só rótulo" }]}
      />,
    );
    botao = screen.getByTestId("botao-texto-0");
    expect(botao.textContent).toBe("Só rótulo");
    expect(botao.querySelector("svg")).toBeNull();

    // No icon and no label: returns to the text line.
    rerender(<BotoesDoBot botId="abc" nome="Radio" botoes={[{ texto: "[a1] oi", actions: acoes }]} />);
    expect(screen.getByTestId("botao-texto-0").className).toContain("participant-botao-texto");
  });

  it("o botão de ícone/label também abre o popup", () => {
    montar([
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

  it("texto longo não é cortado no popup", () => {
    const corpo = "linha de texto ".repeat(300); // ~4500 caracteres
    montar([
      {
        texto: `[a1] ${corpo} fim`,
        actions: { a1: { action: "pedir", actionText: "Pedir" } },
      },
    ]);
    fireEvent.click(screen.getByTestId("botao-texto-0"));
    const popup = screen.getByTestId("botoes-do-bot");
    expect(popup.textContent).toContain("fim");
    expect(popup.textContent?.length).toBeGreaterThan(4000);
  });

  it("chave sem ação no mapa continua texto", () => {
    montar([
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

  it("o SVG do bot é sanitizado antes de desenhar", () => {
    const { container } = montar([
      icone({ Icone: '<svg onload="alert(1)"><script>alert(2)</script><path d="M0 0h1"/></svg>' }),
    ]);
    expect(container.querySelector("script")).toBeNull();
    expect(screen.getByTestId("botao-tocar").innerHTML).not.toContain("onload");
    expect(container.querySelector("path")).not.toBeNull();
  });

  it("aplica os styles permitidos e ignora o resto", () => {
    montar([icone({ styles: "background:#1f2937;position:fixed" })]);
    const botao = screen.getByTestId("botao-tocar") as HTMLElement;
    expect(botao.style.background).toContain("31, 41, 55");
    expect(botao.style.position).toBe("");
  });

  it("sem botões, não desenha nada", () => {
    const { container } = montar([]);
    expect(container.querySelector(".participant-botoes")).toBeNull();
  });
});
