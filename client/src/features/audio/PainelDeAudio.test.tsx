import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PainelDeAudio } from "./PainelDeAudio";

const turn = vi.hoisted(() => ({ tem: false }));

vi.mock("@/lib/runtime", () => ({
  temTurn: () => turn.tem,
  diagnosticoDeAudio: () => ({ contexto: null, microfone: null, transmissao: null }),
  estadoDaProtecao: () => ({ cancelador: null, cancelamentoAtivo: false }),
  ajustarGanhoDoMicrofone: vi.fn(),
  ajustarSensibilidade: vi.fn(),
  ajustarVolumeGeral: vi.fn(),
  trocarPreferenciasDoMicrofone: vi.fn(),
  nivelDoMicrofone: () => 0,
}));

const ancora = () => new DOMRect(10, 10, 40, 40);

describe("painel de áudio: situação da conexão", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("avisa quando há só STUN, que é o que falha entre redes restritas", () => {
    turn.tem = false;
    render(<PainelDeAudio ancora={ancora()} aoFechar={() => {}} />);
    expect(screen.getByTestId("situacao-do-turn")).toHaveTextContent("Só STUN");
  });

  it("e confirma quando há TURN configurado", () => {
    turn.tem = true;
    render(<PainelDeAudio ancora={ancora()} aoFechar={() => {}} />);
    expect(screen.getByTestId("situacao-do-turn")).toHaveTextContent(
      "TURN configurado",
    );
  });
});
