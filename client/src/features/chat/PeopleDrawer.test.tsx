import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { usePeople } from "@/stores/people";
import type { ChannelPerson } from "@/types/signaling-internal";
import { PeopleDrawer } from "./PeopleDrawer";

const PEOPLE: ChannelPerson[] = [
  { userName: "ana", online: true },
  { userName: "zeca", online: false },
  { userName: "bot-um", online: true, bot: true },
  { userName: "bot-dois", online: false, bot: true },
];

describe("people drawer", () => {
  beforeEach(() => {
    usePeople.setState({
      lists: { MURAL: PEOPLE },
      loading: {},
      error: {},
    });
  });

  it("opens on All with users and bots, then filters Users and Bots", () => {
    render(<PeopleDrawer code="MURAL" open onClose={() => {}} />);

    expect(screen.getByTestId("tab-all")).toHaveTextContent("Todos · 4");
    expect(screen.getByTestId("tab-users")).toHaveTextContent("Usuários · 2");
    expect(screen.getByTestId("tab-bots")).toHaveTextContent("Bots · 2");
    // Todos is the main tab: both humans and bots are listed.
    expect(screen.getByTestId("person-MURAL-ana")).toBeInTheDocument();
    expect(screen.getByTestId("person-MURAL-bot-um")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("tab-users"));
    expect(screen.getByTestId("person-MURAL-ana")).toBeInTheDocument();
    expect(screen.queryByTestId("person-MURAL-bot-um")).toBeNull();

    fireEvent.click(screen.getByTestId("tab-bots"));
    expect(screen.queryByTestId("person-MURAL-ana")).toBeNull();
    expect(screen.getByTestId("person-MURAL-bot-um")).toBeInTheDocument();
  });
});
