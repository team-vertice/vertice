import { beforeEach, describe, expect, it, vi } from "vitest";
import { useVpn } from "./vpn";

vi.mock("@/lib/runtime", () => ({
  entrarNaRedeDaSala: vi.fn(),
  reportarConexaoDaRede: vi.fn(),
}));

describe("vpn store", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useVpn.getState().limpar();
    useVpn.setState({
      code: null,
      networkId: null,
      capacity: 0,
      conectados: 0,
      secretMode: null,
      credentials: null,
      phase: "off",
      error: null,
      ownIp: null,
      peerIps: {},
      peerPings: {},
    });
  });

  it("drops the stale tunnel and reconnects when the server changes the network id", async () => {
    useVpn.setState({
      code: "PATIO",
      networkId: "vertice-velho-PATIO",
      capacity: 8,
      conectados: 2,
      phase: "connected",
      credentials: {
        code: "PATIO",
        provider: "nuvia",
        networkId: "vertice-velho-PATIO",
        capacidade: 8,
        secretMode: "internal",
      },
    });

    useVpn.getState().atualizarEstado({
      code: "PATIO",
      ativo: true,
      capacidade: 8,
      networkId: "vertice-novo-PATIO",
      conectados: 0,
      provider: "nuvia",
    });

    const estado = useVpn.getState();
    expect(estado.phase).toBe("connecting");
    expect(estado.networkId).toBe("vertice-novo-PATIO");
    expect(estado.credentials).toBeNull();

    await vi.waitFor(async () => {
      const { entrarNaRedeDaSala } = await import("@/lib/runtime");
      expect(entrarNaRedeDaSala).toHaveBeenCalledWith("PATIO");
    });
  });

  it("does not reconnect when the network id is the same", () => {
    useVpn.setState({
      code: "PATIO",
      networkId: "vertice-igual-PATIO",
      phase: "connected",
    });

    useVpn.getState().atualizarEstado({
      code: "PATIO",
      ativo: true,
      capacidade: 8,
      networkId: "vertice-igual-PATIO",
      conectados: 3,
      provider: "nuvia",
    });

    expect(useVpn.getState().phase).toBe("connected");
    expect(useVpn.getState().conectados).toBe(3);
  });

  it("hands the relay, UDP endpoint and subnet to the agent", async () => {
    const connect = vi.fn(async () => ({ ok: true }));
    (window as unknown as { vertice?: unknown }).vertice = {
      desktop: true,
      platform: "linux",
      vpn: {
        disponivel: vi.fn(async () => true),
        status: vi.fn(async () => ({ installed: true })),
        connect,
        setFirewall: vi.fn(),
        onStatus: () => () => {},
        disconnect: vi.fn(),
      },
    };
    useVpn.getState().receberCredenciais({
      code: "PATIO",
      provider: "nuvia",
      networkId: "vertice-abc-PATIO",
      capacidade: 8,
      secretMode: "internal",
      secret: "segredo",
      server: "https://relay.exemplo",
      serverUdp: "relay.exemplo:443",
      subnet: "10.99.0.0/16",
    });

    await vi.waitFor(() => expect(connect).toHaveBeenCalled());
    expect(connect).toHaveBeenCalledWith(
      expect.objectContaining({
        server: "https://relay.exemplo",
        serverUdp: "relay.exemplo:443",
        subnet: "10.99.0.0/16",
        secret: "segredo",
      }),
    );
    delete (window as unknown as { vertice?: unknown }).vertice;
  });

  it("stops reconnecting when the network id keeps changing", () => {
    useVpn.setState({
      code: "PATIO",
      networkId: "vertice-a-PATIO",
      phase: "connected",
    });
    useVpn.getState().atualizarEstado({
      code: "PATIO",
      ativo: true,
      capacidade: 8,
      networkId: "vertice-b-PATIO",
      conectados: 0,
    });
    expect(useVpn.getState().phase).toBe("connecting");

    useVpn.getState().atualizarEstado({
      code: "PATIO",
      ativo: true,
      capacidade: 8,
      networkId: "vertice-c-PATIO",
      conectados: 0,
    });
    expect(useVpn.getState().phase).toBe("error");
    expect(useVpn.getState().error).toBe("vpn.networkFlapping");
  });

  it("reports the disconnect only once while the server repeats the inactive state", async () => {
    const { reportarConexaoDaRede } = await import("@/lib/runtime");
    // `relatarEstado` resolves the runtime through a dynamic import; let the
    // previous test's report land before counting this one.
    await new Promise((resolve) => setTimeout(resolve, 30));
    vi.clearAllMocks();
    (window as unknown as { vertice?: unknown }).vertice = {
      desktop: true,
      platform: "linux",
      vpn: { disconnect: vi.fn(async () => ({ ok: true })) },
    };
    useVpn.setState({
      code: "PATIO",
      networkId: "vertice-x-PATIO",
      phase: "connected",
    });
    const inativo = { code: "PATIO", ativo: false, capacidade: 0 };
    useVpn.getState().atualizarEstado(inativo);
    useVpn.getState().atualizarEstado(inativo);
    useVpn.getState().atualizarEstado(inativo);
    await vi.waitFor(() =>
      expect(reportarConexaoDaRede).toHaveBeenCalledTimes(1),
    );
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(reportarConexaoDaRede).toHaveBeenCalledTimes(1);
    delete (window as unknown as { vertice?: unknown }).vertice;
  });

  it("clears the tunnel when the network is turned off", () => {
    useVpn.setState({
      code: "PATIO",
      networkId: "vertice-x-PATIO",
      phase: "connected",
    });

    useVpn.getState().atualizarEstado({
      code: "PATIO",
      ativo: false,
      capacidade: 0,
    });

    expect(useVpn.getState().phase).toBe("off");
    expect(useVpn.getState().code).toBe("PATIO");
    expect(useVpn.getState().networkId).toBeNull();
  });
});
