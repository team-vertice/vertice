import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useCall } from "@/stores/call";
import type { RoomSummary } from "@/types/signaling-internal";
import { PreviaDaSala } from "./RoomPreview";

const ROOM: RoomSummary = {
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
      cargo: { name: "DJ", color: "#c7f277" },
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

describe("spy voice room", () => {
  beforeEach(() => useCall.setState({ room: null }));

  it("shows who is in the room, without stage controls", () => {
    render(<PreviaDaSala sala={ROOM} />);
    expect(screen.getByTestId("previa-contagem")).toHaveTextContent("2");
    expect(screen.getByTestId("previa-p1")).toHaveTextContent("ana");
    expect(screen.getByTestId("previa-p1")).toHaveTextContent("DJ");
    expect(screen.getByTestId("previa-p2")).toHaveTextContent("zeca");
    // No volume, "drawing attention" or entering: those who read from the outside do not act on it.
    expect(screen.queryByTestId(/^abrir-volume-/)).toBeNull();
    expect(screen.queryByTestId(/^chamar-atencao-/)).toBeNull();
    expect(screen.getByTestId("previa-aviso")).toHaveTextContent(/lendo Pátio sem entrar/i);
  });

  it("an empty room stays highlighted", () => {
    render(<PreviaDaSala sala={{ ...ROOM, count: 0, participantes: [] }} />);
    expect(screen.getByTestId("previa-contagem")).toHaveTextContent("0");
    expect(screen.getByTestId("previa-vazia")).toHaveTextContent(/sala vazia/i);
  });

  it("remembers which call the person continues on", () => {
    useCall.setState({
      room: { code: "ESTUDIO", name: "Estúdio", description: "", icon: "◒", tipo: "voz" },
    });
    render(<PreviaDaSala sala={ROOM} />);
    expect(screen.getByTestId("previa-aviso")).toHaveTextContent(/continua na voz em Estúdio/i);
  });
});

describe("bot in the room", () => {
  it("those who are bots get the badge, and those who are people don't", () => {
    render(
      <PreviaDaSala
        sala={{
          ...ROOM,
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
