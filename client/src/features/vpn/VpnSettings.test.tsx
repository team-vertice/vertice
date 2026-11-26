import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE } from "@/config";
import { useCall } from "@/stores/call";
import { useVpn } from "@/stores/vpn";
import {
  adicionarPortasDoApp,
  agruparApps,
  appCoberto,
  faixasDePortas,
  parseFirewall,
  removerPortasDoApp,
  serializeFirewall,
} from "./firewall";
import { ConfiguracaoDaVpn } from "./VpnSettings";

describe("VPN firewall profile", () => {
  it("parses the canonical custom string into rows", () => {
    const perfil = parseFirewall(
      "custom:tcp:25565,udp:19132-19133,icmp",
    );
    expect(perfil.mode).toBe("custom");
    expect(perfil.icmp).toBe(true);
    expect(perfil.rules).toEqual([
      { protocol: "tcp", start: "25565", end: "" },
      { protocol: "udp", start: "19132", end: "19133" },
    ]);
  });

  it("round-trips a custom profile", () => {
    const texto = "custom:tcp:25565,udp:19132-19133,icmp";
    const perfil = parseFirewall(texto);
    expect(serializeFirewall(perfil.mode, perfil.rules, perfil.icmp)).toBe(
      texto,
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
    const grupos = agruparApps([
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
    expect(grupos).toHaveLength(1);
    expect(grupos[0]?.pids).toEqual([10, 11]);
    expect(grupos[0]?.ports).toEqual([
      { port: 19132, tcp: false, udp: true },
      { port: 25565, tcp: true, udp: false },
    ]);
  });

  it("compacts contiguous ports into ranges", () => {
    expect(
      faixasDePortas(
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
    expect(adicionarPortasDoApp([], app)).toEqual([
      { protocol: "both", start: "25565", end: "" },
    ]);
  });

  it("does not duplicate a protocol already covered", () => {
    expect(
      adicionarPortasDoApp([{ protocol: "tcp", start: "25565", end: "" }], app),
    ).toEqual([
      { protocol: "udp", start: "25565", end: "" },
      { protocol: "tcp", start: "25565", end: "" },
    ]);
  });

  it("only reports the app as covered when TCP and UDP are allowed", () => {
    expect(
      appCoberto([{ protocol: "tcp", start: "25565", end: "" }], app),
    ).toBe(false);
    expect(
      appCoberto([{ protocol: "both", start: "25500", end: "25600" }], app),
    ).toBe(true);
  });

  it("removes one protocol from a shared range and keeps the rest", () => {
    expect(
      removerPortasDoApp(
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
    render(<ConfiguracaoDaVpn />);
    await vi.waitFor(() =>
      expect(screen.getByTestId("vpn-local-endereco")).toHaveValue(
        "a1b2c3d4e5f60708-41237.nuuvia.vpn",
      ),
    );
  });

  it("shows the desktop notice in the browser", () => {
    delete (window as unknown as { vertice?: unknown }).vertice;
    render(<ConfiguracaoDaVpn />);
    expect(screen.getByTestId("vpn-desktop-only")).toHaveTextContent(
      /aplicativo desktop|desktop app|aplicación de escritorio/i,
    );
    expect(screen.queryByTestId("configuracao-da-vpn")).not.toBeInTheDocument();
  });

  it("applies a preset globally", async () => {
    render(<ConfiguracaoDaVpn />);
    await userEvent.click(screen.getByTestId("vpn-modo-games"));
    await userEvent.click(screen.getByTestId("vpn-aplicar"));
    expect(useVpn.getState().firewall).toBe("games");
    expect(localStorage.getItem(STORAGE.vpnFirewall)).toBe("games");
  });

  it("builds a custom rule with TCP+UDP", async () => {
    useVpn.setState({ firewall: "custom:" });
    render(<ConfiguracaoDaVpn />);
    await userEvent.click(screen.getByTestId("vpn-adicionar-regra"));
    await userEvent.type(screen.getByTestId("vpn-regra-0-inicio"), "25565");
    await userEvent.click(screen.getByTestId("vpn-aplicar"));
    expect(useVpn.getState().firewall).toBe("custom:tcp:25565,udp:25565");
    // The TCP+UDP row is not split into two by the store round-trip.
    expect(screen.queryByTestId("vpn-regra-1-inicio")).not.toBeInTheDocument();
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
      render(<ConfiguracaoDaVpn />);
      await userEvent.click(screen.getByTestId("vpn-apps"));
      const botao = await screen.findByTestId("vpn-app-0");
      await userEvent.click(botao);
      expect(screen.getByTestId("vpn-regra-0-inicio")).toHaveValue("25565");
      expect(screen.getByTestId("vpn-app-0")).toHaveTextContent(
        /Remover|Remove|Quitar/,
      );
      await userEvent.click(screen.getByTestId("vpn-app-0"));
      expect(screen.queryByTestId("vpn-regra-0-inicio")).not.toBeInTheDocument();
    } finally {
      (window as unknown as { vertice?: unknown }).vertice = anterior;
    }
  });

  it("adds a manual port row at the top of the table", async () => {
    useVpn.setState({ firewall: "custom:tcp:25565" });
    render(<ConfiguracaoDaVpn />);
    expect(screen.getByTestId("vpn-regra-0-inicio")).toHaveValue("25565");
    await userEvent.click(screen.getByTestId("vpn-adicionar-regra"));
    expect(screen.getByTestId("vpn-regra-0-inicio")).toHaveValue("");
    expect(screen.getByTestId("vpn-regra-1-inicio")).toHaveValue("25565");
  });

  it("keeps apply disabled for an invalid port", async () => {
    useVpn.setState({ firewall: "custom:" });
    render(<ConfiguracaoDaVpn />);
    await userEvent.click(screen.getByTestId("vpn-adicionar-regra"));
    await userEvent.type(screen.getByTestId("vpn-regra-0-inicio"), "70000");
    expect(screen.getByTestId("vpn-aplicar")).toBeDisabled();
  });
});
