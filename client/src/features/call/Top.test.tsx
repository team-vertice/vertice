import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useCall } from "@/stores/call";
import { useChat } from "@/stores/chat";
import type { Room, RoomSummary } from "@/types/signaling-internal";
import { Topo } from "./Top";

const PATIO: RoomSummary = {
  code: "PATIO",
  name: "Pátio",
  description: "",
  icon: "⌁",
  tipo: "voz",
  count: 1,
  participantes: [],
};
const ESTUDIO: RoomSummary = {
  code: "ESTUDIO",
  name: "Estúdio",
  description: "",
  icon: "◒",
  tipo: "voz",
  count: 0,
  participantes: [],
};
const NA_CHAMADA: Room = {
  code: "PATIO",
  name: "Pátio",
  description: "",
  icon: "⌁",
  tipo: "voz",
};

const montar = () => render(<Topo aoAvisar={() => {}} />);

describe("room header", () => {
  beforeEach(() => {
    useCall.setState({ sala: null, salaDeTexto: null, salas: [PATIO, ESTUDIO] });
    useChat.setState({ deFora: false, sala: null });
  });

  it("no room, invites you to choose one", () => {
    montar();
    expect(screen.getByTestId("titulo-da-sala")).toHaveTextContent("Nenhuma sala");
    expect(screen.getByText(/escolha uma sala na barra lateral/i)).toBeInTheDocument();
  });

  it("spy voice room appears with name and invitation code hidden", () => {
    useChat.setState({ deFora: true, sala: "ESTUDIO" });
    montar();
    expect(screen.getByTestId("titulo-da-sala")).toHaveTextContent("Estúdio");
    expect(screen.getByText("sala de voz · lendo sem entrar")).toBeInTheDocument();
    expect(screen.queryByTestId("codigo-da-sala")).toBeNull();
  });

  it("reading another room from within a call, shows both", () => {
    useCall.setState({ sala: NA_CHAMADA });
    useChat.setState({ deFora: true, sala: "ESTUDIO" });
    montar();
    expect(screen.getByTestId("titulo-da-sala")).toHaveTextContent("Estúdio");
    expect(screen.getByText("sala de voz · na voz em Pátio")).toBeInTheDocument();
  });

  it("in the call itself, it shows the code to invite", () => {
    useCall.setState({ sala: NA_CHAMADA });
    montar();
    expect(screen.getByTestId("titulo-da-sala")).toHaveTextContent("Pátio");
    expect(screen.getByText("sala de voz ativa")).toBeInTheDocument();
    expect(screen.getByTestId("codigo-da-sala")).toHaveTextContent("PATIO");
  });
});
