import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { usePeople } from "@/stores/people";
import type { ChannelPerson } from "@/types/signaling-internal";
import { GavetaDePessoas } from "./PeopleDrawer";

const PEOPLE: ChannelPerson[] = [
  { usuario: "ana", online: true },
  { usuario: "zeca", online: false },
  { usuario: "bot-um", online: true, bot: true },
  { usuario: "bot-dois", online: false, bot: true },
];

describe("people drawer", () => {
  beforeEach(() => {
    usePeople.setState({
      listas: { MURAL: PEOPLE },
      carregando: {},
      erro: {},
    });
  });

  it("opens on Todos with users and bots, then filters Users and Bots", () => {
    render(<GavetaDePessoas code="MURAL" aberta aoFechar={() => {}} />);

    expect(screen.getByTestId("aba-todos")).toHaveTextContent("Todos · 4");
    expect(screen.getByTestId("aba-usuarios")).toHaveTextContent("Usuários · 2");
    expect(screen.getByTestId("aba-bots")).toHaveTextContent("Bots · 2");
    // Todos is the main tab: both humans and bots are listed.
    expect(screen.getByTestId("pessoa-MURAL-ana")).toBeInTheDocument();
    expect(screen.getByTestId("pessoa-MURAL-bot-um")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("aba-usuarios"));
    expect(screen.getByTestId("pessoa-MURAL-ana")).toBeInTheDocument();
    expect(screen.queryByTestId("pessoa-MURAL-bot-um")).toBeNull();

    fireEvent.click(screen.getByTestId("aba-bots"));
    expect(screen.queryByTestId("pessoa-MURAL-ana")).toBeNull();
    expect(screen.getByTestId("pessoa-MURAL-bot-um")).toBeInTheDocument();
  });
});
