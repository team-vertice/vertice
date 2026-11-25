import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { usePeople } from "@/stores/people";
import type { ChannelPerson } from "@/types/signaling-internal";
import { ListaDePessoas } from "./PeopleList";

const PEOPLE: ChannelPerson[] = [
  { usuario: "ana", online: true, cargo: { name: "DJ", color: "#c7f277" } },
  { contaId: "c1", usuario: "dono", online: true, dono: true, cargo: { name: "Dono", color: "#f0c674" } },
  { usuario: "visita", online: true, visitante: true },
  { contaId: "c2", usuario: "zeca", online: false },
];

function montar(people: ChannelPerson[] | undefined, extra: { carregando?: boolean; erro?: string } = {}) {
  usePeople.setState({
    listas: people ? { MURAL: people } : {},
    carregando: extra.carregando ? { MURAL: true } : {},
    erro: extra.erro ? { MURAL: extra.erro } : {},
  });
}

describe("quem enxerga o canal", () => {
  beforeEach(() => usePeople.setState({ listas: {}, carregando: {}, erro: {} }));

  it("separates online from offline, with role and guest", () => {
    montar(PEOPLE);
    render(<ListaDePessoas code="MURAL" />);

    expect(screen.getByRole("region", { name: "Online" })).toHaveTextContent("Online · 3");
    expect(screen.getByRole("region", { name: "Offline" })).toHaveTextContent("Offline · 1");
    expect(screen.getByTestId("pessoa-MURAL-ana")).toHaveAttribute("data-online", "true");
    expect(screen.getByTestId("pessoa-MURAL-ana")).toHaveTextContent("DJ");
    expect(screen.getByTestId("pessoa-MURAL-dono")).toHaveTextContent("Dono");
    expect(screen.getByTestId("pessoa-MURAL-visita")).toHaveTextContent("visitante");
    expect(screen.getByTestId("pessoa-MURAL-zeca")).toHaveAttribute("data-online", "false");
    expect(screen.getByTestId("pessoa-MURAL-zeca")).toHaveTextContent("Offline");
  });

  it("only invisible goes to offline; away and busy stay online", () => {
    montar([
      { usuario: "ana", online: true, status: "ausente" },
      { usuario: "bia", online: true, status: "ocupado" },
      { usuario: "carla", online: true, status: "invisivel" },
      { usuario: "zeca", online: false, status: null },
    ]);
    render(<ListaDePessoas code="MURAL" />);

    expect(screen.getByRole("region", { name: "Online" })).toHaveTextContent(
      "Online · 2",
    );
    expect(screen.getByRole("region", { name: "Offline" })).toHaveTextContent(
      "Offline · 2",
    );
    expect(screen.getByTestId("pessoa-MURAL-ana")).toHaveAttribute(
      "data-online",
      "true",
    );
    expect(screen.getByTestId("pessoa-MURAL-bia")).toHaveAttribute(
      "data-online",
      "true",
    );
    expect(screen.getByTestId("pessoa-MURAL-carla")).toHaveAttribute(
      "data-online",
      "false",
    );
    expect(screen.getByTestId("pessoa-MURAL-carla")).toHaveAttribute(
      "data-status",
      "invisivel",
    );
    expect(screen.getByTestId("pessoa-MURAL-carla")).toHaveTextContent(
      "Offline",
    );
    expect(screen.getByTestId("pessoa-MURAL-bia")).toHaveTextContent(
      "Ocupado",
    );
    expect(
      screen
        .getByTestId("pessoa-MURAL-ana")
        .querySelector(".people-state"),
    ).toHaveAttribute("data-status", "ausente");
  });

  it("shows the display name, with the login next to it when different", () => {
    montar([
      { contaId: "c1", usuario: "marina", exibicao: "Marina Costa", online: true },
      { contaId: "c2", usuario: "zeca", exibicao: "zeca", online: true },
    ]);
    render(<ListaDePessoas code="MURAL" />);

    const comNick = screen.getByTestId("pessoa-MURAL-marina");
    expect(comNick).toHaveTextContent("Marina Costa");
    expect(comNick).toHaveTextContent("@marina");

    // Nickname the same as login: repeating it wouldn't help anyone.
    expect(screen.getByTestId("pessoa-MURAL-zeca")).not.toHaveTextContent("@zeca");
  });

  it("only the section with people appears", () => {
    montar([{ usuario: "ana", online: true }]);
    render(<ListaDePessoas code="MURAL" />);
    expect(screen.getByRole("region", { name: "Online" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Offline" })).toBeNull();
  });

  it("says it is searching while the server does not respond", () => {
    montar(undefined, { carregando: true });
    render(<ListaDePessoas code="MURAL" />);
    expect(screen.getByText(/procurando quem enxerga/i)).toBeInTheDocument();
  });

  it("shows the server error instead of the list", () => {
    montar(undefined, { erro: "Não consegui listar quem vê esta sala." });
    render(<ListaDePessoas code="MURAL" />);
    const panel = screen.getByTestId("pessoas-MURAL");
    expect(panel).toHaveTextContent(/não consegui listar/i);
    expect(panel).not.toHaveTextContent(/online ·/i);
  });
});
