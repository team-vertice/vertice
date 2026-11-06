// Room Permission Rules: What @all, Role, and Account Do, and Who Passes over the top. Pure
// module — no banks, sockets or HTTP here.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  TARGET_ALL,
  roleTarget,
  accountTarget,
  validTarget,
  cleanRoomPermissions,
  canInRoom,
  resolvedPermissions,
  ROOM_PERMISSIONS,
} from "./room-permissions.js";

const account = (extra = {}) => ({
  id: "conta-1",
  usuario: "marina",
  dono: false,
  convidado: false,
  cargos: [],
  permissoes: [],
  ...extra,
});

const guest = () => ({
  id: null,
  usuario: "visita",
  dono: false,
  convidado: true,
  cargos: [],
  permissoes: [],
});

describe("permissions per room", () => {
  it("a room without exceptions is open to everyone, including guests", () => {
    assert.equal(canInRoom(account(), {}, "acessar"), true);
    assert.equal(canInRoom(account(), {}, "conversar"), true);
    assert.equal(canInRoom(guest(), {}, "acessar"), true);
    assert.equal(canInRoom(null, {}, "acessar"), false);
  });

  it("@all deny closes the room for guests and for those without an exception", () => {
    const permissions = { [TARGET_ALL]: { acessar: "negar" } };
    assert.equal(canInRoom(guest(), permissions, "acessar"), false);
    assert.equal(canInRoom(account(), permissions, "acessar"), false);
    // Only the closed key closes: conversation continues as it was.
    assert.equal(canInRoom(account(), permissions, "conversar"), true);
  });

  it("a role with allow beats the closed @all", () => {
    const permissions = {
      [TARGET_ALL]: { acessar: "negar" },
      [roleTarget("membro")]: { acessar: "permitir" },
    };
    assert.equal(
      canInRoom(account({ cargos: [{ id: "membro", posicao: 10 }] }), permissions, "acessar"),
      true,
    );
    // Guest has no role: remains outside.
    assert.equal(canInRoom(guest(), permissions, "acessar"), false);
  });

  it("a role with deny closes it for those who have the role", () => {
    const permissions = { [roleTarget("membro")]: { conversar: "negar" } };
    const marina = account({ cargos: [{ id: "membro", posicao: 10 }] });
    assert.equal(canInRoom(marina, permissions, "conversar"), false);
    assert.equal(canInRoom(account(), permissions, "conversar"), true);
  });

  it("between two roles, allow beats deny", () => {
    const permissions = {
      [roleTarget("membro")]: { conversar: "negar" },
      [roleTarget("dj")]: { conversar: "permitir" },
    };
    const marina = account({
      cargos: [
        { id: "membro", posicao: 10 },
        { id: "dj", posicao: 40 },
      ],
    });
    assert.equal(canInRoom(marina, permissions, "conversar"), true);
  });

  it("the account exception has the final say", () => {
    const permissions = {
      [TARGET_ALL]: { conversar: "negar" },
      [roleTarget("membro")]: { conversar: "permitir" },
      [accountTarget("conta-1")]: { conversar: "negar" },
    };
    const marina = account({ cargos: [{ id: "membro", posicao: 10 }] });
    assert.equal(canInRoom(marina, permissions, "conversar"), false);

    const allowedRoom = {
      [TARGET_ALL]: { conversar: "negar" },
      [accountTarget("conta-1")]: { conversar: "permitir" },
    };
    assert.equal(canInRoom(marina, allowedRoom, "conversar"), true);
  });

  it("Owner and Administrator override the exceptions", () => {
    const permissions = { [TARGET_ALL]: { acessar: "negar", conversar: "negar" } };
    assert.equal(
      canInRoom(account({ dono: true }), permissions, "acessar"),
      true,
    );
    assert.equal(
      canInRoom(account({ permissoes: ["administrador"] }), permissions, "conversar"),
      true,
    );
  });

  it("the bot overrides like the Owner (the token is what limits it)", () => {
    const permissions = {
      [TARGET_ALL]: { acessar: "negar", conversar: "negar" },
      [accountTarget("bot-1")]: { acessar: "negar", conversar: "negar" },
    };
    const profile = account({ id: "bot-1", bot: true });
    assert.equal(canInRoom(profile, permissions, "acessar"), true);
    assert.equal(canInRoom(profile, permissions, "conversar"), true);
    assert.deepEqual(
      resolvedPermissions(profile, permissions),
      Object.fromEntries(ROOM_PERMISSIONS.map((item) => [item.chave, true])),
    );
    // Without `bot`, the same account is locked.
    assert.equal(canInRoom(account({ id: "bot-1" }), permissions, "acessar"), false);
  });

  it("resolvedPermissions entrega todas as chaves do catálogo resolvidas", () => {
    const permissions = { [TARGET_ALL]: { conversar: "negar" } };
    const resolved = resolvedPermissions(account(), permissions);
    assert.equal(Object.keys(resolved).length, ROOM_PERMISSIONS.length);
    assert.equal(resolved.acessar, true);
    assert.equal(resolved.conversar, false);
    // Management and moderation start closed, so a plain member cannot use them just
    // because the room has no exception.
    assert.equal(resolved.gerenciar_sala, false);
    assert.equal(resolved.gerenciar_permissoes, false);
    assert.equal(resolved.fixar_mensagens, false);
    assert.equal(resolved.apagar_mensagens, false);
  });
});

describe("cleanup of the exception map", () => {
  it("discards unknown target, key and value", () => {
    const clean = cleanRoomPermissions({
      [TARGET_ALL]: { acessar: "permitir", conversar: "talvez", outra: "negar" },
      [roleTarget("membro")]: { conversar: "negar" },
      "cargo:../etc": { acessar: "negar" },
      "usuario:1": { acessar: "negar" },
      nada: "sim",
    });
    assert.deepEqual(clean, {
      [TARGET_ALL]: { acessar: "permitir" },
      [roleTarget("membro")]: { conversar: "negar" },
    });
  });

  it("an exception left with only invalid values disappears", () => {
    assert.deepEqual(
      cleanRoomPermissions({ [TARGET_ALL]: { conversar: "não" } }),
      {},
    );
    assert.deepEqual(cleanRoomPermissions(null), {});
    assert.deepEqual(cleanRoomPermissions([]), {});
  });

  it("validTarget accepts @all, role and account", () => {
    assert.equal(validTarget(TARGET_ALL), true);
    assert.equal(validTarget(roleTarget("membro")), true);
    assert.equal(validTarget(accountTarget("1a2b3c")), true);
    assert.equal(validTarget("cargo:"), false);
    assert.equal(validTarget("@todos"), false);
  });
});
