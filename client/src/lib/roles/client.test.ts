import { beforeEach, describe, expect, it } from "vitest";
import { useRoles } from "@/stores/roles";
import type { ServerMessage } from "@/types/signaling";
import { createRole, connectRoles, listRoles } from "./client";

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
    },
    receive: (message: ServerMessage) => listener?.(message),
    sent: sent,
  };
}

const role = {
  id: "dj",
  name: "DJ",
  color: "#c7f277",
  position: 40,
  permissions: ["moderar_chat"] as const,
  system: false,
};

describe("role client", () => {
  beforeEach(() => {
    useRoles.getState().clear();
  });

  it("apply the list and select the first role", () => {
    const fake = fakeChannel();
    connectRoles({ channel: fake.channel });
    fake.receive({
      type: "role:listed",
      roles: [{ ...role, permissions: ["moderar_chat"] }],
      myMaxRole: 1000,
    });
    expect(useRoles.getState().roles).toHaveLength(1);
    expect(useRoles.getState().selectedId).toBe("dj");
    expect(useRoles.getState().myMaxRole).toBe(1000);
  });

  it("applies members and updates a single member", () => {
    const fake = fakeChannel();
    connectRoles({ channel: fake.channel });
    fake.receive({
      type: "member:listed",
      members: [
        {
          accountId: "1",
          userName: "marina",
          email: null,
          owner: false,
          roles: [{ ...role, permissions: ["moderar_chat"] }],
        },
      ],
    });
    fake.receive({
      type: "member:updated",
      member: {
        accountId: "1",
        userName: "marina",
        email: null,
        owner: false,
        roles: [],
      },
    });
    expect(useRoles.getState().members[0]?.roles).toEqual([]);
  });

  it("server error becomes message on screen", () => {
    const fake = fakeChannel();
    connectRoles({ channel: fake.channel });
    fake.receive({
      type: "account:error",
      message: "Você não tem permissão para isso.",
      errorCode: "permissao",
      origin: "role:create",
    });
    expect(useRoles.getState().error).toBe(
      "Você não tem permissão para isso.",
    );
    expect(useRoles.getState().saving).toBe(false);
  });

  it("create sends the protocol and turns on the saving state", () => {
    const fake = fakeChannel();
    connectRoles({ channel: fake.channel });
    createRole("DJ", "#c7f277", ["moderar_chat"]);
    expect(useRoles.getState().saving).toBe(true);
    expect(fake.sent.at(-1)).toEqual({
      type: "role:create",
      name: "DJ",
      color: "#c7f277",
      permissions: ["moderar_chat"],
    });
  });

  it("list asks for the list and marks by loading", () => {
    const fake = fakeChannel();
    connectRoles({ channel: fake.channel });
    listRoles();
    expect(useRoles.getState().loading).toBe(true);
    expect(fake.sent.at(-1)).toEqual({ type: "role:list" });
  });

  it("logging out clears the roles screen", () => {
    const fake = fakeChannel();
    connectRoles({ channel: fake.channel });
    useRoles.setState({ roles: [{ ...role, permissions: ["moderar_chat"] }] });
    fake.receive({ type: "logged-out" });
    expect(useRoles.getState().roles).toEqual([]);
  });
});
