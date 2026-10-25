import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import type { Sala, SalaResumo } from "@/types/signaling";
import { Topo } from "./Topo";

const PATIO: SalaResumo = {
  code: "PATIO",
  name: "Pátio",
  description: "",
  icon: "⌁",
  tipo: "voz",
  count: 1,
  participantes: [],
};
const ESTUDIO: SalaResumo = {
  code: "ESTUDIO",
  name: "Estúdio",
  description: "",
  icon: "◒",
  tipo: "voz",
  count: 0,
  participantes: [],
};
const NA_CHAMADA: Sala = {
  code: "PATIO",
  name: "Pátio",
  description: "",
  icon: "⌁",
  tipo: "voz",
};

const montar = () => render(<Topo aoAvisar={() => {}} />);

describe("cabeçalho da sala", () => {
  beforeEach(() => {
    useChamada.setState({ sala: null, salaDeTexto: null, salas: [PATIO, ESTUDIO] });
    useChat.setState({ deFora: false, sala: null });
  });

  it("sem sala, convida a escolher uma", () => {
    montar();
    expect(screen.getByTestId("titulo-da-sala")).toHaveTextContent("Nenhuma sala");
    expect(screen.getByText(/escolha uma sala na barra lateral/i)).toBeInTheDocument();
  });

  it("sala de voz espiada aparece com nome e código do convite escondidos", () => {
    useChat.setState({ deFora: true, sala: "ESTUDIO" });
    montar();
    expect(screen.getByTestId("titulo-da-sala")).toHaveTextContent("Estúdio");
    expect(screen.getByText("sala de voz · lendo sem entrar")).toBeInTheDocument();
    expect(screen.queryByTestId("codigo-da-sala")).toBeNull();
  });

  it("lendo outra sala de dentro de uma chamada, mostra as duas", () => {
    useChamada.setState({ sala: NA_CHAMADA });
    useChat.setState({ deFora: true, sala: "ESTUDIO" });
    montar();
    expect(screen.getByTestId("titulo-da-sala")).toHaveTextContent("Estúdio");
    expect(screen.getByText("sala de voz · na voz em Pátio")).toBeInTheDocument();
  });

  it("na própria chamada, mostra o código para convidar", () => {
    useChamada.setState({ sala: NA_CHAMADA });
    montar();
    expect(screen.getByTestId("titulo-da-sala")).toHaveTextContent("Pátio");
    expect(screen.getByText("sala de voz ativa")).toBeInTheDocument();
    expect(screen.getByTestId("codigo-da-sala")).toHaveTextContent("PATIO");
  });
});
