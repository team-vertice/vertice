import { beforeEach, describe, expect, it } from "vitest";
import { useIdentity } from "@/stores/identity";
import type { ServerMessage } from "@/types/signaling-internal";
import { setDisplayName, connectIdentity, changeUsername } from "./client";

function fakeChannel() {
  let listener: ((mensagem: ServerMessage) => void) | null = null;
  const sent: unknown[] = [];
  return {
    channel: {
      onMessage: (newItem: (mensagem: ServerMessage) => void) => {
        listener = newItem;
        return () => {
          listener = null;
        };
      },
      send: (message: unknown) => sent.push(message),
      token: "tok",
    },
    receive: (message: ServerMessage) => listener?.(message),
    sent: sent,
  };
}

describe("identity client", () => {
  beforeEach(() => {
    useIdentity.setState({ saving: false, error: null });
  });

  it("asks for the display name and badge you are recording", () => {
    const fake = fakeChannel();
    connectIdentity({ channel: fake.channel });

    setDisplayName("Marina Costa");

    expect(fake.sent).toEqual([
      { type: "account:display", displayName: "Marina Costa" },
    ]);
    expect(useIdentity.getState().saving).toBe(true);
  });

  it("change login along with password", () => {
    const fake = fakeChannel();
    connectIdentity({ channel: fake.channel });

    changeUsername("marina-nova", "senha-boa-123");

    expect(fake.sent).toEqual([
      { type: "account:username", username: "marina-nova", password: "senha-boa-123" },
    ]);
  });

  it("the new profile ends the recording", () => {
    const fake = fakeChannel();
    connectIdentity({ channel: fake.channel });
    setDisplayName("Marina");

    fake.receive({
      type: "account:profile",
      profile: {
        id: "conta-1",
        userName: "marina",
        displayName: "Marina",
        owner: false,
        guest: false,
        roles: [],
        permissions: [],
      },
    });

    expect(useIdentity.getState().saving).toBe(false);
    expect(useIdentity.getState().error).toBeNull();
  });

  it("only shows the error that is from the tab account", () => {
    const fake = fakeChannel();
    connectIdentity({ channel: fake.channel });
    setDisplayName("Marina");

    // role error: the roles screen shows it.
    fake.receive({
      type: "account:error",
      message: "Você não tem permissão para isso.",
      origin: "cargo:criar",
    });
    expect(useIdentity.getState().error).toBeNull();
    expect(useIdentity.getState().saving).toBe(true);

    fake.receive({
      type: "account:error",
      message: "Já existe alguém com esse nome de exibição.",
      errorCode: "conflito",
      origin: "conta:exibicao",
    });
    expect(useIdentity.getState().error).toMatch(/já existe alguém/i);
    expect(useIdentity.getState().saving).toBe(false);
  });

  it("leaving clears the next person's error", () => {
    const fake = fakeChannel();
    connectIdentity({ channel: fake.channel });
    useIdentity.setState({ error: "antigo", saving: true });

    fake.receive({ type: "logged-out" });

    expect(useIdentity.getState().error).toBeNull();
    expect(useIdentity.getState().saving).toBe(false);
  });
});
