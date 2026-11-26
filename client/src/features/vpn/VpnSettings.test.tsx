import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE } from "@/config";
import { useCall } from "@/stores/call";
import { useVpn } from "@/stores/vpn";
import {
  addAppPorts,
  groupApps,
  appCovered,
  portRanges,
  parseFirewall,
  removeAppPorts,
  serializeFirewall,
} from "./firewall";
import { VpnSettings } from "./VpnSettings";

describe("VPN firewall profile", () => {
  it("parses the canonical custom string into rows", () => {
    const profile = parseFirewall(
      "custom:tcp:25565,udp:19132-19133,icmp",
    );
    expect(profile.mode).toBe("custom");
    expect(profile.icmp).toBe(true);
    expect(profile.rules).toEqual([
      { protocol: "tcp", start: "25565", end: "" },
      { protocol: "udp", start: "19132", end: "19133" },
    ]);
  });

  it("round-trips a custom profile", () => {
    const text = "custom:tcp:25565,udp:19132-19133,icmp";
    const profile = parseFirewall(text);
    expect(serializeFirewall(profile.mode, profile.rules, profile.icmp)).toBe(
      text,
    );
  });

  it("rejects an inverted range and an empty start", () => {
    expect(
      serializeFirewall(
        "custom",
        [{ protocol: "tcp", start: "3000", end: "2000" }],
        false,
      ),
    ).toBeNull();
    expect(
      serializeFirewall(
        "custom",
        [{ protocol: "udp", start: "", end: "2000" }],
        false,
      ),
    ).toBeNull();
  });

  it("ignores empty rows", () => {
    expect(
      serializeFirewall(
        "custom",
        [{ protocol: "both", start: "", end: "" }],
        false,
      ),
    ).toBe("custom:");
  });
});

describe("VPN firewall app picker", () => {
  it("groups PIDs of the same process and merges their ports", () => {
    const groups = groupApps([
      {
        pid: 10,
        process: "code",
        label: "",
        ports: [{ port: 25565, tcp: true, udp: false }],
      },
      {
        pid: 11,
        process: "Code",
        label: "",
        ports: [{ port: 19132, tcp: false, udp: true }],
      },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.pids).toEqual([10, 11]);
    expect(groups[0]?.ports).toEqual([
      { port: 19132, tcp: false, udp: true },
      { port: 25565, tcp: true, udp: false },
    ]);
  });

  it("compacts contiguous ports into ranges", () => {
    expect(
      portRanges(
        [
          { port: 19132, tcp: false, udp: true },
          { port: 25565, tcp: true, udp: false },
          { port: 25566, tcp: true, udp: false },
          { port: 25567, tcp: true, udp: false },
        ],
        "tcp",
      ),
    ).toEqual(["25565-25567"]);
  });

  const app = {
    ports: [{ port: 25565, tcp: true, udp: true }],
  };

  it("imports an app as one TCP+UDP rule", () => {
    expect(addAppPorts([], app)).toEqual([
      { protocol: "both", start: "25565", end: "" },
    ]);
  });

  it("does not duplicate a protocol already covered", () => {
    expect(
      addAppPorts([{ protocol: "tcp", start: "25565", end: "" }], app),
    ).toEqual([
      { protocol: "udp", start: "25565", end: "" },
      { protocol: "tcp", start: "25565", end: "" },
    ]);
  });

  it("only reports the app as covered when TCP and UDP are allowed", () => {
    expect(
      appCovered([{ protocol: "tcp", start: "25565", end: "" }], app),
    ).toBe(false);
    expect(
      appCovered([{ protocol: "both", start: "25500", end: "25600" }], app),
    ).toBe(true);
  });

  it("removes one protocol from a shared range and keeps the rest", () => {
    expect(
      removeAppPorts(
        [{ protocol: "both", start: "25500", end: "25600" }],
        { ports: [{ port: 25565, tcp: true, udp: false }] },
      ),
    ).toEqual([
      { protocol: "both", start: "25500", end: "25564" },
      { protocol: "udp", start: "25565", end: "" },
      { protocol: "both", start: "25566", end: "25600" },
    ]);
  });
});

describe("VPN settings tab", () => {
  beforeEach(() => {
    (window as unknown as { vertice?: unknown }).vertice = {
      desktop: true,
      platform: "linux",
      vpn: { disconnect: vi.fn(), setFirewall: vi.fn(), listApps: vi.fn() },
    };
    localStorage.removeItem(STORAGE.vpnFirewall);
    useVpn.setState({ firewall: "all", code: null });
  });

  afterEach(() => {
    delete (window as unknown as { vertice?: unknown }).vertice;
  });

  it("generates the local VPN address from the identity and embedded server port", async () => {
    (window as unknown as { vertice?: unknown }).vertice = {
      desktop: true,
      platform: "linux",
      servidor: vi.fn(async () => ({
        emUso: "http://localhost:41237",
        configurado: null,
        embutido: true,
      })),
      vpn: {
        status: vi.fn(async () => ({
          installed: true,
          fingerprint: "a1b2c3d4e5f60708",
        })),
        connect: vi.fn(),
        disconnect: vi.fn(),
        onStatus: () => () => {},
        setFirewall: vi.fn(),
        listApps: vi.fn(),
      },
    };
    useCall.setState({ mode: "local" });
    render(<VpnSettings />);
    await vi.waitFor(() =>
      expect(screen.getByTestId("vpn-local-address")).toHaveValue(
        "a1b2c3d4e5f60708-41237.nuuvia.vpn",
      ),
    );
  });

  it("shows the desktop notice in the browser", () => {
    delete (window as unknown as { vertice?: unknown }).vertice;
    render(<VpnSettings />);
    expect(screen.getByTestId("vpn-desktop-only")).toHaveTextContent(
      /aplicativo desktop|desktop app|aplicación de escritorio/i,
    );
    expect(screen.queryByTestId("vpn-settings")).not.toBeInTheDocument();
  });

  it("applies a preset globally", async () => {
    render(<VpnSettings />);
    await userEvent.click(screen.getByTestId("vpn-mode-games"));
    await userEvent.click(screen.getByTestId("vpn-aplicar"));
    expect(useVpn.getState().firewall).toBe("games");
    expect(localStorage.getItem(STORAGE.vpnFirewall)).toBe("games");
  });

  it("builds a custom rule with TCP+UDP", async () => {
    useVpn.setState({ firewall: "custom:" });
    render(<VpnSettings />);
    await userEvent.click(screen.getByTestId("vpn-add-rule"));
    await userEvent.type(screen.getByTestId("vpn-rule-0-start"), "25565");
    await userEvent.click(screen.getByTestId("vpn-aplicar"));
    expect(useVpn.getState().firewall).toBe("custom:tcp:25565,udp:25565");
    // The TCP+UDP row is not split into two by the store round-trip.
    expect(screen.queryByTestId("vpn-rule-1-start")).not.toBeInTheDocument();
  });

  it("imports and removes the ports of a running app", async () => {
    const listApps = vi.fn().mockResolvedValue({
      ok: true,
      apps: [
        {
          pid: 4242,
          process: "java",
          label: "TCP 25565",
          ports: [{ port: 25565, tcp: true, udp: false }],
        },
      ],
    });
    const anterior = (window as unknown as { vertice?: unknown }).vertice;
    (window as unknown as { vertice?: unknown }).vertice = {
      desktop: true,
      platform: "linux",
      vpn: { listApps },
    };
    try {
      useVpn.setState({ firewall: "custom:" });
      render(<VpnSettings />);
      await userEvent.click(screen.getByTestId("vpn-apps"));
      const botao = await screen.findByTestId("vpn-app-0");
      await userEvent.click(botao);
      expect(screen.getByTestId("vpn-rule-0-start")).toHaveValue("25565");
      expect(screen.getByTestId("vpn-app-0")).toHaveTextContent(
        /Remover|Remove|Quitar/,
      );
      await userEvent.click(screen.getByTestId("vpn-app-0"));
      expect(screen.queryByTestId("vpn-rule-0-start")).not.toBeInTheDocument();
    } finally {
      (window as unknown as { vertice?: unknown }).vertice = anterior;
    }
  });

  it("adds a manual port row at the top of the table", async () => {
    useVpn.setState({ firewall: "custom:tcp:25565" });
    render(<VpnSettings />);
    expect(screen.getByTestId("vpn-rule-0-start")).toHaveValue("25565");
    await userEvent.click(screen.getByTestId("vpn-add-rule"));
    expect(screen.getByTestId("vpn-rule-0-start")).toHaveValue("");
    expect(screen.getByTestId("vpn-rule-1-start")).toHaveValue("25565");
  });

  it("keeps apply disabled for an invalid port", async () => {
    useVpn.setState({ firewall: "custom:" });
    render(<VpnSettings />);
    await userEvent.click(screen.getByTestId("vpn-add-rule"));
    await userEvent.type(screen.getByTestId("vpn-rule-0-start"), "70000");
    expect(screen.getByTestId("vpn-aplicar")).toBeDisabled();
  });
});
