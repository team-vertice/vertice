import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import { useVpn } from "@/stores/vpn";
import { VpnRoomButton } from "./VpnRoomButton";

vi.mock("@/lib/runtime", () => ({ entrarNaRedeDaSala: vi.fn() }));
const runtime = await import("@/lib/runtime");

const sala = {
  code: "SALA",
  name: "Sala",
  vpn: { ativo: true, capacidade: 4, conectados: 0 },
};

describe("room VPN button", () => {
  afterEach(() => {
    useCall.setState({ room: null });
    useVpn.setState({ code: null, phase: "off" });
    delete (window as unknown as { vertice?: unknown }).vertice;
  });

  it("asks the server to join when clicked", async () => {
    (window as unknown as { vertice?: unknown }).vertice = {
      desktop: true,
      platform: "linux",
      vpn: {
        disponivel: vi.fn(async () => true),
        status: vi.fn(async () => ({ installed: true })),
        disconnect: vi.fn(),
      },
    };
    useCall.setState({ room: sala as never });
    render(<VpnRoomButton />);

    await userEvent.click(screen.getByTestId("botao-vpn-sala"));
    expect(runtime.entrarNaRedeDaSala).toHaveBeenCalledWith("SALA");
    expect(screen.getByTestId("botao-vpn-sala")).toHaveTextContent("0/4");
  });

  it("does not appear in the browser (no agent)", () => {
    useCall.setState({ room: sala as never });
    render(<VpnRoomButton />);
    expect(screen.queryByTestId("botao-vpn-sala")).not.toBeInTheDocument();
  });
});
