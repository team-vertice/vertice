import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useCall } from "@/stores/call";
import type { RoomSummary } from "@/types/signaling-internal";
import { RoomPreview } from "./RoomPreview";

const ROOM: RoomSummary = {
  code: "PATIO",
  roomName: "Pátio",
  description: "conversa leve",
  icon: "⌁",
  kind: "voice",
  count: 2,
  participants: [
    {
      id: "p1",
      userName: "ana",
      account: true,
      muted: false,
      screenSharing: false,
      deafened: false,
      role: { name: "DJ", color: "#c7f277" },
    },
    {
      id: "p2",
      userName: "zeca",
      account: false,
      muted: true,
      screenSharing: false,
      deafened: false,
      role: null,
    },
  ],
};

describe("spy voice room", () => {
  beforeEach(() => useCall.setState({ room: null }));

  it("shows who is in the room, without stage controls", () => {
    render(<RoomPreview room={ROOM} />);
    expect(screen.getByTestId("preview-count")).toHaveTextContent("2");
    expect(screen.getByTestId("preview-p1")).toHaveTextContent("ana");
    expect(screen.getByTestId("preview-p1")).toHaveTextContent("DJ");
    expect(screen.getByTestId("preview-p2")).toHaveTextContent("zeca");
    // No volume, "drawing attention" or entering: those who read from the outside do not act on it.
    expect(screen.queryByTestId(/^open-volume-/)).toBeNull();
    expect(screen.queryByTestId(/^chamar-atencao-/)).toBeNull();
    expect(screen.getByTestId("notice-preview")).toHaveTextContent(/lendo Pátio sem entrar/i);
  });

  it("an empty room stays highlighted", () => {
    render(<RoomPreview room={{ ...ROOM, count: 0, participants: [] }} />);
    expect(screen.getByTestId("preview-count")).toHaveTextContent("0");
    expect(screen.getByTestId("empty-preview")).toHaveTextContent(/sala vazia/i);
  });

  it("remembers which call the person continues on", () => {
    useCall.setState({
      room: { code: "ESTUDIO", roomName: "Estúdio", description: "", icon: "◒", kind: "voice" },
    });
    render(<RoomPreview room={ROOM} />);
    expect(screen.getByTestId("notice-preview")).toHaveTextContent(/continua na voz em Estúdio/i);
  });
});

describe("bot in the room", () => {
  it("those who are bots get the badge, and those who are people don't", () => {
    render(
      <RoomPreview
        room={{
          ...ROOM,
          count: 2,
          participants: [
            {
              id: "b1",
              userName: "Rádio",
              account: false,
              muted: false,
              screenSharing: false,
              deafened: false,
              role: null,
              bot: true,
            },
            {
              id: "p1",
              userName: "ana",
              account: true,
              muted: false,
              screenSharing: false,
              deafened: false,
              role: null,
            },
          ],
        }}
      />,
    );
    expect(screen.getByTestId("preview-b1")).toHaveTextContent("BOT");
    expect(screen.getByTestId("preview-p1")).not.toHaveTextContent("BOT");
  });
});
