import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useChamada } from "@/stores/chamada";
import type { SalaResumo } from "@/types/signaling";
import { PreviaDaSala } from "./PreviaDaSala";

const SALA: SalaResumo = {
  code: "PATIO",
  name: "Pátio",
  description: "conversa leve",
  icon: "⌁",
  tipo: "voz",
  count: 2,
  participantes: [
    {
      id: "p1",
      name: "ana",
      account: true,
      muted: false,
      screenSharing: false,
      deafened: false,
      cargo: { nome: "DJ", cor: "#c7f277" },
    },
    {
      id: "p2",
      name: "zeca",
      account: false,
      muted: true,
      screenSharing: false,
      deafened: false,
      cargo: null,
    },
  ],
};

describe("sala de voz espiada", () => {
  beforeEach(() => useChamada.setState({ sala: null }));

  it("mostra quem está na sala, sem os controles do palco", () => {
    render(<PreviaDaSala sala={SALA} />);
    expect(screen.getByTestId("previa-contagem")).toHaveTextContent("2");
    expect(screen.getByTestId("previa-p1")).toHaveTextContent("ana");
    expect(screen.getByTestId("previa-p1")).toHaveTextContent("DJ");
    expect(screen.getByTestId("previa-p2")).toHaveTextContent("zeca");
    // No volume, "drawing attention" or entering: those who read from the outside do not act on it.
    expect(screen.queryByTestId(/^abrir-volume-/)).toBeNull();
    expect(screen.queryByTestId(/^chamar-atencao-/)).toBeNull();
    expect(screen.getByTestId("previa-aviso")).toHaveTextContent(/lendo Pátio sem entrar/i);
  });

  it("sala vazia continua em evidência", () => {
    render(<PreviaDaSala sala={{ ...SALA, count: 0, participantes: [] }} />);
    expect(screen.getByTestId("previa-contagem")).toHaveTextContent("0");
    expect(screen.getByTestId("previa-vazia")).toHaveTextContent(/sala vazia/i);
  });

  it("lembra em qual chamada a pessoa continua", () => {
    useChamada.setState({
      sala: { code: "ESTUDIO", name: "Estúdio", description: "", icon: "◒", tipo: "voz" },
    });
    render(<PreviaDaSala sala={SALA} />);
    expect(screen.getByTestId("previa-aviso")).toHaveTextContent(/continua na voz em Estúdio/i);
  });
});

describe("bot na sala", () => {
  it("quem é bot leva o selo, e quem é gente não", () => {
    render(
      <PreviaDaSala
        sala={{
          ...SALA,
          count: 2,
          participantes: [
            {
              id: "b1",
              name: "Rádio",
              account: false,
              muted: false,
              screenSharing: false,
              deafened: false,
              cargo: null,
              bot: true,
            },
            {
              id: "p1",
              name: "ana",
              account: true,
              muted: false,
              screenSharing: false,
              deafened: false,
              cargo: null,
            },
          ],
        }}
      />,
    );
    expect(screen.getByTestId("previa-b1")).toHaveTextContent("BOT");
    expect(screen.getByTestId("previa-p1")).not.toHaveTextContent("BOT");
  });
});
