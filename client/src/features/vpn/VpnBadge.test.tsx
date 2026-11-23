import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useVpn } from "@/stores/vpn";
import { VpnBadge } from "./VpnBadge";

describe("VPN badge", () => {
  beforeEach(() => {
    (window as unknown as { vertice?: unknown }).vertice = {
      desktop: true,
      platform: "linux",
      vpn: {},
    };
  });

  afterEach(() => {
    useVpn.setState({ peerIps: {}, peerPings: {} });
    delete (window as unknown as { vertice?: unknown }).vertice;
  });

  it("shows the address and the mesh ping on hover", async () => {
    useVpn.setState({
      peerIps: { abc: "10.240.1.2" },
      peerPings: { abc: 37 },
    });
    render(<VpnBadge ip="10.240.1.2" />);

    fireEvent.pointerEnter(screen.getByTestId("vpn-badge"));
    const pop = await screen.findByTestId("vpn-badge-pop");
    expect(pop).toHaveTextContent("10.240.1.2");
    expect(pop).toHaveTextContent("37 ms");
  });

  it("copies the address with the copy button", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(<VpnBadge ip="10.240.1.9" />);

    fireEvent.pointerEnter(screen.getByTestId("vpn-badge"));
    fireEvent.click(await screen.findByTestId("vpn-badge-copiar"));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith("10.240.1.9"),
    );
  });

  it("shows the desktop notice in the browser while staying visible", () => {
    delete (window as unknown as { vertice?: unknown }).vertice;
    render(<VpnBadge ip="10.240.1.2" />);
    expect(screen.getByTestId("vpn-badge")).toBeInTheDocument();
    fireEvent.pointerEnter(screen.getByTestId("vpn-badge"));
    expect(screen.getByTestId("vpn-badge-pop")).toHaveTextContent(
      /aplicativo desktop|desktop app|aplicación de escritorio/i,
    );
    expect(screen.queryByTestId("vpn-badge-copiar")).not.toBeInTheDocument();
  });

  it("shows a dash when there is no address or measurement yet", () => {
    render(<VpnBadge ip={null} />);
    fireEvent.pointerEnter(screen.getByTestId("vpn-badge"));
    const pop = screen.getByTestId("vpn-badge-pop");
    expect(pop).toHaveTextContent("—");
  });
});
