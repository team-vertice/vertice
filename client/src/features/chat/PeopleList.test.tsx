import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { usePeople } from "@/stores/people";
import type { ChannelPerson } from "@/types/signaling-internal";
import { PeopleList } from "./PeopleList";

const PEOPLE: ChannelPerson[] = [
  { userName: "ana", online: true, role: { name: "DJ", color: "#c7f277" } },
  { accountId: "c1", userName: "dono", online: true, owner: true, role: { name: "Dono", color: "#f0c674" } },
  { userName: "visita", online: true, guest: true },
  { accountId: "c2", userName: "zeca", online: false },
];

function mount(people: ChannelPerson[] | undefined, extra: { loading?: boolean; error?: string } = {}) {
  usePeople.setState({
    lists: people ? { MURAL: people } : {},
    loading: extra.loading ? { MURAL: true } : {},
    error: extra.error ? { MURAL: extra.error } : {},
  });
}

describe("who can see the channel", () => {
  beforeEach(() => usePeople.setState({ lists: {}, loading: {}, error: {} }));

  it("separates online from offline, with role and guest", () => {
    mount(PEOPLE);
    render(<PeopleList code="MURAL" />);

    expect(screen.getByRole("region", { name: "Online" })).toHaveTextContent("Online · 3");
    expect(screen.getByRole("region", { name: "Offline" })).toHaveTextContent("Offline · 1");
    expect(screen.getByTestId("person-MURAL-ana")).toHaveAttribute("data-online", "true");
    expect(screen.getByTestId("person-MURAL-ana")).toHaveTextContent("DJ");
    expect(screen.getByTestId("person-MURAL-dono")).toHaveTextContent("Dono");
    expect(screen.getByTestId("person-MURAL-visita")).toHaveTextContent("visitante");
    expect(screen.getByTestId("person-MURAL-zeca")).toHaveAttribute("data-online", "false");
    expect(screen.getByTestId("person-MURAL-zeca")).toHaveTextContent("Offline");
  });

  it("only invisible goes to offline; away and busy stay online", () => {
    mount([
      { userName: "ana", online: true, status: "away" },
      { userName: "bia", online: true, status: "busy" },
      { userName: "carla", online: true, status: "invisible" },
      { userName: "zeca", online: false, status: null },
    ]);
    render(<PeopleList code="MURAL" />);

    expect(screen.getByRole("region", { name: "Online" })).toHaveTextContent(
      "Online · 2",
    );
    expect(screen.getByRole("region", { name: "Offline" })).toHaveTextContent(
      "Offline · 2",
    );
    expect(screen.getByTestId("person-MURAL-ana")).toHaveAttribute(
      "data-online",
      "true",
    );
    expect(screen.getByTestId("person-MURAL-bia")).toHaveAttribute(
      "data-online",
      "true",
    );
    expect(screen.getByTestId("person-MURAL-carla")).toHaveAttribute(
      "data-online",
      "false",
    );
    expect(screen.getByTestId("person-MURAL-carla")).toHaveAttribute(
      "data-status",
      "invisible",
    );
    expect(screen.getByTestId("person-MURAL-carla")).toHaveTextContent(
      "Offline",
    );
    expect(screen.getByTestId("person-MURAL-bia")).toHaveTextContent(
      "Ocupado",
    );
    expect(
      screen
        .getByTestId("person-MURAL-ana")
        .querySelector(".people-state"),
    ).toHaveAttribute("data-status", "away");
  });

  it("shows the display name, with the login next to it when different", () => {
    mount([
      { accountId: "c1", userName: "marina", displayName: "Marina Costa", online: true },
      { accountId: "c2", userName: "zeca", displayName: "zeca", online: true },
    ]);
    render(<PeopleList code="MURAL" />);

    const comNick = screen.getByTestId("person-MURAL-marina");
    expect(comNick).toHaveTextContent("Marina Costa");
    expect(comNick).toHaveTextContent("@marina");

    // Nickname the same as login: repeating it wouldn't help anyone.
    expect(screen.getByTestId("person-MURAL-zeca")).not.toHaveTextContent("@zeca");
  });

  it("only the section with people appears", () => {
    mount([{ userName: "ana", online: true }]);
    render(<PeopleList code="MURAL" />);
    expect(screen.getByRole("region", { name: "Online" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Offline" })).toBeNull();
  });

  it("says it is searching while the server does not respond", () => {
    mount(undefined, { loading: true });
    render(<PeopleList code="MURAL" />);
    expect(screen.getByText(/procurando quem enxerga/i)).toBeInTheDocument();
  });

  it("shows the server error instead of the list", () => {
    mount(undefined, { error: "Não consegui listar quem vê esta sala." });
    render(<PeopleList code="MURAL" />);
    const panel = screen.getByTestId("people-MURAL");
    expect(panel).toHaveTextContent(/não consegui listar/i);
    expect(panel).not.toHaveTextContent(/online ·/i);
  });
});
