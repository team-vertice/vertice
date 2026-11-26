// The accounts module through its public interface: register, sign in, JWT, guest, roles and
// hierarchy. SQLite database in memory, fake connections — nothing here depends on the server
// HTTP/WebSocket.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createAccounts } from "./index.js";

const SECRET = "teste-de-segredo-com-mais-de-32-caracteres";
let folder;
let accountsModule;
const sockets = [];

function socket(name = "socket") {
  const s = {
    id: name,
    ip: "127.0.0.1",
    name: null,
    caixa: [],
    readyState: 1,
  };
  sockets.push(s);
  return s;
}

const last = (s, kind) =>
  [...s.caixa].reverse().find((message) => message.type === kind);

async function send(s, message) {
  const handled = await accountsModule.onMessage(s, message);
  assert.equal(handled, true, `unhandled message: ${message.type}`);
  return s.caixa.at(-1);
}

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "vertice-contas-"));
  accountsModule = await createAccounts({
    connections: {
      send: (s, message) => s.caixa.push(message),
      all: () => sockets.filter((s) => s.name),
      onLogout: () => {},
    },
    dataDir: folder,
    databaseFile: ":memory:",
    secret: SECRET,
    minPassword: 8,
  });
});

after(async () => {
  await accountsModule.close();
  await rm(folder, { recursive: true, force: true });
});

describe("accounts and sessions", () => {
  it("the first registered account becomes Owner and receives a JWT", async () => {
    const owner = socket("dono");
    await send(owner, {
      type: "register",
      username: "dono",
      password: "senha-boa-123",
    });
    const auth = last(owner, "auth");
    assert.ok(auth.access);
    assert.equal(auth.profile.owner, true);
    assert.ok(auth.profile.permissions.includes("administrador"));
    assert.equal(last(owner, "authenticated").account, true);

    const found = await accountsModule.socketByAccess(auth.access);
    assert.equal(found, owner);
    assert.equal(owner.name, "dono");
    assert.deepEqual(accountsModule.mainRoleOf(auth.profile.id), {
      nome: "Dono",
      cor: "#f0c674",
      dono: true,
    });
  });

  it("the second account starts as Member", async () => {
    const member = socket("membro");
    await send(member, {
      type: "register",
      username: "marina",
      password: "senha-boa-123",
    });
    const auth = last(member, "auth");
    assert.equal(auth.profile.owner, false);
    assert.deepEqual(
      auth.profile.roles.map((role) => role.id),
      ["membro"],
    );
    assert.deepEqual(auth.profile.permissions, []);
  });

  it("a guest receives a JWT without roles and without refresh", async () => {
    const s = socket("convidado");
    await send(s, { type: "guest", guestName: "visita" });
    const auth = last(s, "auth");
    assert.equal(auth.refresh, undefined);
    assert.equal(auth.profile.guest, true);
    assert.deepEqual(auth.profile.permissions, []);
  });

  it("rejects a short password and a repeated name without leaking details", async () => {
    const s = socket("curta");
    await send(s, { type: "register", username: "ana", password: "123" });
    assert.match(last(s, "auth-error").message, /8 caracteres/);

    const t = socket("repetido");
    await send(t, {
      type: "register",
      username: "dono",
      password: "senha-boa-123",
    });
    assert.equal(
      last(t, "auth-error").message,
      "Essa conta já existe nesta instância.",
    );

    const u = socket("errado");
    await send(u, {
      type: "login",
      username: "dono",
      password: "senha-errada",
    });
    assert.equal(last(u, "auth-error").message, "Nome ou senha incorretos.");
  });
});


describe("renewal and roles", () => {
  it("renews the access token and detects a reused refresh", async () => {
    const s = socket("renova");
    await send(s, {
      type: "login",
      username: "marina",
      password: "senha-boa-123",
    });
    const first = last(s, "auth");
    await send(s, { type: "renew", refresh: first.refresh });
    const second = last(s, "auth");
    assert.notEqual(second.refresh, first.refresh);

    // Returning with the old refresh is a sign of copying: the entire session crashes.
    await send(s, { type: "renew", refresh: first.refresh });
    assert.equal(
      last(s, "auth-error")?.message,
      "Sessão expirada. Entre de novo.",
    );
    assert.equal(last(s, "session-expired")?.reason, "reuse");
  });

  it("the Owner creates a role and sees it in the list", async () => {
    const owner = sockets.find((s) => s.name === "dono");
    await send(owner, {
      type: "role:create",
      name: "DJ",
      color: "#c7f277",
      permissions: ["moderar_chat"],
    });
    const list = last(owner, "role:listed");
    const dj = list.roles.find((role) => role.name === "DJ");
    assert.ok(dj);
    assert.deepEqual(dj.permissions, ["moderar_chat"]);
  });

  it("the Owner assigns the role and the member receives the new profile immediately", async () => {
    const owner = sockets.find((s) => s.name === "dono");
    const marina = sockets.find((s) => s.name === "marina");
    const list = last(owner, "role:listed");
    const dj = list.roles.find((role) => role.name === "DJ");
    await send(owner, {
      type: "member:assign",
      accountId: marina.conta.id,
      roleId: dj.id,
    });
    const profile = last(marina, "account:profile");
    assert.ok(profile.profile.permissions.includes("moderar_chat"));
    assert.equal(profile.profile.roles[0].name, "DJ");
    assert.equal(accountsModule.can(marina, "moderar_chat"), true);
  });

  it("those without permission receive conta:erro, not silence", async () => {
    const marina = sockets.find((s) => s.name === "marina");
    await send(marina, {
      type: "role:create",
      name: "Invasor",
      color: "#ffffff",
      permissions: ["administrador"],
    });
    const error = last(marina, "account:error");
    assert.equal(error.errorCode, "permissao");
    assert.equal(
      last(marina, "role:listed").roles.some((c) => c.name === "Invasor"),
      false,
    );
  });

  it("hierarchy prevents editing a role at your own level", async () => {
    const owner = sockets.find((s) => s.name === "dono");
    const marina = sockets.find((s) => s.name === "marina");
    const list = last(owner, "role:listed");
    const admin = list.roles.find((role) => role.name === "Administrador");
    await send(owner, {
      type: "member:assign",
      accountId: marina.conta.id,
      roleId: admin.id,
    });
    await send(marina, {
      type: "role:edit",
      id: admin.id,
      name: "Administrador 2",
    });
    assert.equal(last(marina, "account:error").errorCode, "hierarquia");
  });

  it("logout drops the session and the JWT stops working", async () => {
    const s = socket("sai");
    await send(s, {
      type: "login",
      username: "marina",
      password: "senha-boa-123",
    });
    const auth = last(s, "auth");
    await send(s, { type: "logout" });
    assert.equal(last(s, "logged-out")?.type, "logged-out");
    assert.equal(await accountsModule.socketByAccess(auth.access), null);
  });

  it("the Owner edits, reorders and deletes a role", async () => {
    const owner = sockets.find((s) => s.name === "dono");
    let list = last(owner, "role:listed");
    const dj = list.roles.find((role) => role.name === "DJ");
    await send(owner, {
      type: "role:edit",
      id: dj.id,
      name: "DJ residente",
      color: "#f0c674",
    });
    list = last(owner, "role:listed");
    const edited = list.roles.find((role) => role.id === dj.id);
    assert.equal(edited.name, "DJ residente");
    assert.equal(edited.color, "#f0c674");

    await send(owner, {
      type: "role:reorder",
      ids: [dj.id, ...list.roles.filter((c) => c.id !== dj.id).map((c) => c.id)],
    });
    list = last(owner, "role:listed");
    assert.equal(list.roles[0].id, dj.id);

    await send(owner, { type: "role:remove", id: dj.id });
    list = last(owner, "role:listed");
    assert.equal(list.roles.some((role) => role.id === dj.id), false);
  });
});
