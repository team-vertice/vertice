import { describe, expect, it } from "vitest";
import { canEditHomeScreen } from "./permissions";

describe("home screen permission", () => {
  it("always allows the Owner, even without any permission", () => {
    expect(
      canEditHomeScreen({ owner: true, permissions: [], guest: false }),
    ).toBe(true);
  });

  it("never shows the editor to a guest in server mode", () => {
    expect(
      canEditHomeScreen(
        { owner: true, permissions: [], guest: true },
        { local: false },
      ),
    ).toBe(false);
  });

  it("allows the host-machine guest in local mode", () => {
    expect(
      canEditHomeScreen(
        { owner: true, permissions: [], guest: true },
        { local: true },
      ),
    ).toBe(true);
  });

  it("allows administrators and the dedicated permission", () => {
    expect(
      canEditHomeScreen({
        owner: false,
        permissions: ["administrador"],
        guest: false,
      }),
    ).toBe(true);
    expect(
      canEditHomeScreen({
        owner: false,
        permissions: ["gerenciar_tela_inicial"],
        guest: false,
      }),
    ).toBe(true);
  });

  it("denies members without the permission", () => {
    expect(
      canEditHomeScreen({
        owner: false,
        permissions: ["moderar_chat"],
        guest: false,
      }),
    ).toBe(false);
    expect(canEditHomeScreen(null)).toBe(false);
  });
});
