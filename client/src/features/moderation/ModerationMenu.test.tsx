import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { MenuDeModeracao } from "./ModerationMenu";

vi.mock("@/lib/runtime", () => ({ moderarUsuario: vi.fn() }));
const runtime = await import("@/lib/runtime");

const target = () => {
  const element = document.createElement("li");
  element.setAttribute("data-moderacao", "");
  element.setAttribute("data-alvo-id", "peer-2");
  element.setAttribute("data-alvo-nome", "Marina");
  element.setAttribute("data-alvo-tag", "marina");
  element.setAttribute("data-alvo-online", "1");
  element.setAttribute("data-alvo-servidor-mudo", "0");
  element.setAttribute("data-alvo-servidor-surdo", "1");
  document.body.append(element);
  return element;
};

const profile = (permissions: string[]) =>
  ({
    id: "me",
    userName: "eu",
    displayName: "eu",
    owner: false,
    guest: false,
    roles: [],
    permissions: permissions,
  }) as never;

beforeEach(() => {
  useCall.setState({ name: "eu", profile: profile([]) });
});

describe("moderation menu", () => {
  it("shows ban, server mute and server deafen to a moderator", () => {
    useCall.setState({
      profile: profile([
        "banir_membros",
        "silenciar_membros",
        "ensurdecer_membros",
      ]),
    });
    render(<MenuDeModeracao />);
    fireEvent.contextMenu(target(), { clientX: 20, clientY: 20 });

    expect(screen.getByTestId("menu-moderacao")).toBeInTheDocument();
    expect(screen.getByTestId("moderacao-banir-ip")).toBeInTheDocument();
    expect(screen.getByTestId("moderacao-banir-tag")).toBeInTheDocument();
    expect(screen.getByTestId("moderacao-mutar")).toHaveTextContent(
      "Mutar voz no servidor",
    );
    expect(screen.getByTestId("moderacao-ensurdecer")).toHaveTextContent(
      "Retirar surdez do usuário",
    );
  });

  it("sends the toggle the user chose", () => {
    useCall.setState({ profile: profile(["silenciar_membros"]) });
    render(<MenuDeModeracao />);
    fireEvent.contextMenu(target(), { clientX: 20, clientY: 20 });
    fireEvent.click(screen.getByTestId("moderacao-mutar"));

    expect(runtime.moderarUsuario).toHaveBeenCalledWith(
      "mutar",
      { id: "peer-2", contaId: undefined, nome: "Marina", tag: "marina" },
      true,
      undefined,
      undefined,
    );
    expect(screen.queryByTestId("menu-moderacao")).not.toBeInTheDocument();
  });

  it("keeps the tag ban enabled for an offline account", () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    useCall.setState({ profile: profile(["banir_membros", "silenciar_membros"]) });
    render(<MenuDeModeracao />);
    const offline = target();
    offline.setAttribute("data-alvo-online", "0");
    fireEvent.contextMenu(offline, { clientX: 20, clientY: 20 });

    expect(screen.getByTestId("moderacao-banir-tag")).toBeEnabled();
    expect(screen.getByTestId("moderacao-mutar")).toBeDisabled();
    fireEvent.click(screen.getByTestId("moderacao-banir-tag"));
    expect(runtime.moderarUsuario).toHaveBeenCalledWith(
      "banir",
      {
        id: "peer-2",
        contaId: undefined,
        nome: "Marina",
        tag: "marina",
      },
      undefined,
      undefined,
      "tag",
    );
  });

  it("does not open without a moderation permission", () => {
    render(<MenuDeModeracao />);
    fireEvent.contextMenu(target(), { clientX: 20, clientY: 20 });
    expect(screen.queryByTestId("menu-moderacao")).not.toBeInTheDocument();
  });
});
