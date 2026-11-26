import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONNECTION } from "@/config";
import { SignalingClient } from "./client";

type Listener = (event: unknown) => void;

const socket = (index: number) => {
  const instance = FakeWebSocket.instances[index];
  if (!instance) throw new Error(`socket ${index} was not created`);
  return instance;
};

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  readyState = FakeWebSocket.CONNECTING;
  sent: string[] = [];
  private listeners = new Map<string, Set<Listener>>();

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  addEventListener(type: string, listener: Listener) {
    const list = this.listeners.get(type) ?? new Set<Listener>();
    list.add(listener);
    this.listeners.set(type, list);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    if (this.readyState === FakeWebSocket.CLOSED) return;
    this.readyState = FakeWebSocket.CLOSED;
    this.emit("close");
  }

  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.emit("open");
  }

  fail() {
    this.readyState = FakeWebSocket.CLOSED;
    this.emit("close");
  }

  receive(payload: unknown) {
    if (this.readyState !== FakeWebSocket.OPEN) return;
    this.emit("message", { data: JSON.stringify(payload) });
  }

  private emit(type: string, event: unknown = {}) {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

describe("SignalingClient reconnect", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeWebSocket.instances = [];
    vi.stubGlobal("WebSocket", FakeWebSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("doubles the wait between failed attempts", () => {
    const client = new SignalingClient();
    client.connect();
    socket(0).open();

    socket(0).fail();
    vi.advanceTimersByTime(CONNECTION.reconnectDelay - 1);
    expect(FakeWebSocket.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeWebSocket.instances).toHaveLength(2);

    socket(1).fail();
    vi.advanceTimersByTime(CONNECTION.reconnectDelay * 2 - 1);
    expect(FakeWebSocket.instances).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(FakeWebSocket.instances).toHaveLength(3);

    client.close();
  });

  it("keeps the session token after giving up so retry can authenticate", () => {
    const client = new SignalingClient();
    client.token = "jwt";
    client.connect();
    socket(0).open();
    socket(0).fail();

    vi.advanceTimersByTime(CONNECTION.giveUpTimeout);

    expect(client.state.gaveUp).toBe(true);
    expect(client.state.reconnecting).toBe(false);
    expect(client.token).toBe("jwt");
    client.close();
  });

  it("retries immediately, without duplicating the pending attempt", () => {
    const client = new SignalingClient();
    client.connect();
    socket(0).open();
    socket(0).fail();

    vi.advanceTimersByTime(CONNECTION.reconnectDelay / 2);
    expect(FakeWebSocket.instances).toHaveLength(1);

    client.reconnectNow();
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(client.state.reconnecting).toBe(true);
    expect(client.state.gaveUp).toBe(false);

    // The timer that was pending must not open a third socket.
    vi.advanceTimersByTime(CONNECTION.maxReconnectDelay);
    expect(FakeWebSocket.instances).toHaveLength(2);

    client.close();
  });

  it("resumes silently after the app comes back from the background", () => {
    const client = new SignalingClient();
    client.connect();
    socket(0).open();
    socket(0).fail();
    vi.advanceTimersByTime(CONNECTION.giveUpTimeout);
    expect(client.state.gaveUp).toBe(true);

    const before = FakeWebSocket.instances.length;
    client.resumeSilently();

    expect(FakeWebSocket.instances).toHaveLength(before + 1);
    expect(client.state.gaveUp).toBe(false);
    expect(client.state.reconnecting).toBe(false);
    expect(client.state.connected).toBe(false);

    socket(before).open();
    expect(client.state.connected).toBe(true);
    client.close();
  });

  it("warns about a silent server and takes it back when news arrives", () => {
    const client = new SignalingClient();
    client.connect();
    socket(0).open();
    expect(client.state.connected).toBe(true);

    vi.advanceTimersByTime(CONNECTION.warningSilence);
    expect(client.state.reconnecting).toBe(true);
    expect(client.state.connected).toBe(false);
    expect(client.state.gaveUp).toBe(false);

    socket(0).receive({ type: "echo", t: Date.now() });
    expect(client.state.connected).toBe(true);
    expect(client.state.reconnecting).toBe(false);

    client.close();
  });

  it("dismantles a connection that stayed silent past the limit", () => {
    const client = new SignalingClient();
    client.connect();
    socket(0).open();

    vi.advanceTimersByTime(CONNECTION.acceptableSilence);
    expect(client.state.gaveUp).toBe(true);
    expect(client.state.reconnecting).toBe(false);
    expect(socket(0).readyState).toBe(FakeWebSocket.CLOSED);

    client.close();
  });

  it("never opens a second socket while one is still connecting", () => {
    const client = new SignalingClient();
    client.connect();
    client.connect();
    expect(FakeWebSocket.instances).toHaveLength(1);
    client.close();
  });
});
