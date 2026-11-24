import { beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE } from "@/config";

vi.mock("@/lib/server-url", async (importOriginal) => {
  const atual = await importOriginal<typeof import("@/lib/server-url")>();
  return {
    ...atual,
    // The real probe opens a WebSocket to the mesh IP, which jsdom cannot.
    verificarServidorVertice: vi.fn(async () => "ok"),
  };
});

type Evento = Record<string, unknown>;
type Ouvinte = (evento: Evento) => void;

describe("local Nuuvia VPN store", () => {
  let listeners: Ouvinte[] = [];
  let vpn: {
    status: ReturnType<typeof vi.fn>;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
    onStatus: (ouvinte: Ouvinte) => () => void;
  };
  let store: typeof import("./localVpn");

  const emitir = (evento: Evento) => {
    for (const ouvinte of [...listeners]) ouvinte(evento);
  };

  beforeEach(async () => {
    vi.resetModules();
    listeners = [];
    localStorage.clear();
    vpn = {
      status: vi.fn(async () => ({
        installed: true,
        fingerprint: "a1b2c3d4e5f60708",
      })),
      connect: vi.fn(async () => ({ ok: true })),
      disconnect: vi.fn(async () => ({ ok: true })),
      onStatus: (ouvinte) => {
        listeners.push(ouvinte);
        return () => {
          listeners = listeners.filter((item) => item !== ouvinte);
        };
      },
    };
    (window as unknown as { vertice?: unknown }).vertice = {
      desktop: true,
      platform: "linux",
      servidor: vi.fn(async () => ({
        emUso: "http://localhost:41237",
        configurado: null,
        embutido: true,
      })),
      vpn,
    };
    store = await import("./localVpn");
    store.useLocalVpn.setState({
      mode: "off",
      phase: "off",
      roomName: null,
      password: "",
      ownIp: null,
      hostIp: null,
      serverUrl: null,
      peers: 0,
      error: null,
      ready: false,
    });
  });

  it("parses the address with an optional port", () => {
    expect(store.parseLocalVpnAddress("A1B2C3D4E5F60708.nuuvia.vpn")).toEqual({
      roomName: "a1b2c3d4e5f60708.nuuvia.vpn",
      tag: "a1b2c3d4e5f60708",
      port: 8080,
    });
    expect(
      store.parseLocalVpnAddress("a1b2c3d4e5f60708-41237.nuuvia.vpn"),
    ).toMatchObject({ port: 41237 });
    expect(store.parseLocalVpnAddress("sala.nuuvia.vpn")).toBeNull();
    expect(store.parseLocalVpnAddress("a1b2c3d4e5f60708-99999.nuuvia.vpn")).toBeNull();
  });

  it("builds the host address from the identity tag and real server port", async () => {
    const preparado = await store.useLocalVpn.getState().prepararHost();
    expect(preparado).toEqual({
      roomName: "a1b2c3d4e5f60708-41237.nuuvia.vpn",
      port: 41237,
    });
  });

  it("hosts with capacity 32, create=true and no password by default", async () => {
    (window as unknown as { vertice: { servidor: ReturnType<typeof vi.fn> } }).vertice.servidor =
      vi.fn(async () => ({
        emUso: "http://localhost:8080",
        configurado: null,
        embutido: true,
      }));
    const { roomName } = await store.useLocalVpn.getState().prepararHost();
    const promessa = store.useLocalVpn.getState().criarHost(roomName, "");
    await vi.waitFor(() => expect(vpn.connect).toHaveBeenCalled());
    expect(vpn.connect).toHaveBeenCalledWith(
      expect.objectContaining({
        roomCode: "LOCAL",
        networkId: "a1b2c3d4e5f60708.nuuvia.vpn",
        capacity: 32,
        secret: "",
        create: true,
      }),
    );
    emitir({
      type: "peers",
      roomCode: "LOCAL",
      ownIp: "10.240.5.6",
      peers: [],
    });
    expect(store.useLocalVpn.getState().phase).toBe("connecting");
    emitir({ type: "status", roomCode: "LOCAL", phase: "connected" });
    await expect(promessa).resolves.toBe(true);
    expect(store.useLocalVpn.getState()).toMatchObject({
      mode: "host",
      phase: "connected",
      ownIp: "10.240.5.6",
    });
  });

  it("reconnects a saved join before boot", async () => {
    localStorage.setItem(
      STORAGE.localVpn,
      JSON.stringify({
        roomName: "a1b2c3d4e5f60708-41237.nuuvia.vpn",
        password: "",
      }),
    );
    const promessa = store.useLocalVpn.getState().iniciar();
    await vi.waitFor(() => expect(vpn.connect).toHaveBeenCalled());
    emitir({
      type: "peers",
      roomCode: "LOCAL",
      ownIp: "10.240.5.6",
      peers: [
        {
          name: "host",
          tag: "a1b2c3d4e5f60708",
          ip: "10.240.9.9",
        },
      ],
    });
    expect(store.useLocalVpn.getState().phase).toBe("connecting");
    emitir({ type: "status", roomCode: "LOCAL", phase: "connected" });
    await promessa;
    expect(store.useLocalVpn.getState()).toMatchObject({
      mode: "join",
      phase: "connected",
      ready: true,
      serverUrl: "http://10.240.9.9:41237",
    });
  });

  it("falls back to the local server when a saved join fails", async () => {
    localStorage.setItem(
      STORAGE.localVpn,
      JSON.stringify({
        roomName: "a1b2c3d4e5f60708-41237.nuuvia.vpn",
        password: "",
      }),
    );
    localStorage.setItem(STORAGE.servidor, "http://10.240.9.9:41237");
    const promessa = store.useLocalVpn.getState().iniciar();
    await vi.waitFor(() => expect(vpn.connect).toHaveBeenCalled());
    emitir({
      type: "error",
      roomCode: "LOCAL",
      message: "403 invalid room token",
    });
    await promessa;
    expect(store.useLocalVpn.getState().ready).toBe(true);
    expect(store.useLocalVpn.getState().phase).toBe("error");
    expect(localStorage.getItem(STORAGE.servidor)).toBeNull();
  });

  it("reuses the live agent room after a renderer reload", async () => {
    localStorage.setItem(
      STORAGE.localVpn,
      JSON.stringify({
        roomName: "a1b2c3d4e5f60708-41237.nuuvia.vpn",
        password: "",
      }),
    );
    vpn.status.mockResolvedValue({
      installed: true,
      fingerprint: "a1b2c3d4e5f60708",
      rooms: [
        {
          room: "LOCAL",
          phase: "connected",
          ownIp: "10.240.5.6",
          peers: [
            {
              name: "host",
              tag: "a1b2c3d4e5f60708",
              ip: "10.240.9.9",
            },
          ],
        },
      ],
    });
    await store.useLocalVpn.getState().iniciar();
    // Reconnecting would abort the TAP the agent kept across the reload.
    expect(vpn.connect).not.toHaveBeenCalled();
    expect(store.useLocalVpn.getState()).toMatchObject({
      mode: "join",
      phase: "connected",
      ready: true,
      hostIp: "10.240.9.9",
      serverUrl: "http://10.240.9.9:41237",
    });
  });

  it("joins with create=false, finds the host by tag and points the client at it", async () => {
    const promessa = store.useLocalVpn
      .getState()
      .entrar("a1b2c3d4e5f60708-41237.nuuvia.vpn", "senha");
    await vi.waitFor(() => expect(vpn.connect).toHaveBeenCalled());
    expect(vpn.connect).toHaveBeenCalledWith(
      expect.objectContaining({
        networkId: "a1b2c3d4e5f60708-41237.nuuvia.vpn",
        capacity: 32,
        secret: "senha",
        create: false,
      }),
    );
    emitir({
      type: "peers",
      roomCode: "LOCAL",
      ownIp: "10.240.5.6",
      peers: [
        {
          name: "host",
          tag: "a1b2c3d4e5f60708",
          ip: "10.240.9.9",
        },
      ],
    });
    // The first peers event arrives before the TAP is registered. Pointing
    // signaling at the host here was the reconnection-window bug.
    await Promise.resolve();
    expect(store.useLocalVpn.getState()).toMatchObject({
      phase: "connecting",
      hostIp: "10.240.9.9",
      serverUrl: "http://10.240.9.9:41237",
    });
    emitir({ type: "status", roomCode: "LOCAL", phase: "connected" });
    await expect(promessa).resolves.toBe(true);
    expect(store.useLocalVpn.getState()).toMatchObject({
      mode: "join",
      phase: "connected",
      hostIp: "10.240.9.9",
      serverUrl: "http://10.240.9.9:41237",
    });
    expect(localStorage.getItem(STORAGE.servidor)).toBe(
      "http://10.240.9.9:41237",
    );
    expect(JSON.parse(localStorage.getItem(STORAGE.localVpn) ?? "{}")).toEqual({
      roomName: "a1b2c3d4e5f60708-41237.nuuvia.vpn",
      password: "senha",
    });
  });
});
