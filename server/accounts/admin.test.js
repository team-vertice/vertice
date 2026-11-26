// Admin account operations through the module's public surface: listing without
// secrets, editing the display name/login, and resetting the password (which
// must invalidate the old password and close live sockets).
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createAccounts } from "./index.js";

const SECRET = "teste-admin-contas-com-mais-de-32-caracteres";
let folder;
let accounts;
let dono;
let ana;
let donoId;
let anaId;
const sockets = [];
const logoutCalls = [];

function socket(name) {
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
  const handled = await accounts.onMessage(s, message);
  assert.equal(handled, true, `unhandled message: ${message.type}`);
  return s.caixa.at(-1);
}

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "vertice-admin-contas-"));
  accounts = await createAccounts({
    connections: {
      send: (s, message) => s.caixa.push(message),
      all: () => sockets.filter((s) => s.name),
      onLogout: (s) => logoutCalls.push(s.id),
    },
    dataDir: folder,
    databaseFile: ":memory:",
    secret: SECRET,
    minPassword: 8,
  });

  dono = socket("dono");
  await send(dono, {
    type: "register",
    username: "dono",
    password: "senha-boa-123",
  });
  donoId = last(dono, "auth").profile.id;

  ana = socket("ana");
  await send(ana, {
    type: "register",
    username: "ana",
    password: "senha-ana-123",
  });
  anaId = last(ana, "auth").profile.id;
});

after(async () => {
  await accounts?.close();
  await rm(folder, { recursive: true, force: true });
});

describe("admin account list", () => {
  it("lists every account without salt/hash and marks who is online", async () => {
    const lista = await accounts.adminList();
    assert.equal(lista.length, 2);
    const owner = lista.find((user) => user.usuario === "dono");
    const member = lista.find((user) => user.usuario === "ana");
    assert.ok(owner && member);
    assert.equal(owner.dono, true);
    assert.equal(owner.cargo.nome, "Dono");
    assert.equal(owner.comSenha, true);
    assert.equal(owner.online, true);
    assert.equal(member.dono, false);
    assert.equal(member.online, true);
    for (const user of lista) {
      assert.equal("hash" in user, false);
      assert.equal("sal" in user, false);
    }
  });
});

describe("admin account updates", () => {
  it("changes the display name and keeps online sockets in sync", async () => {
    const atualizado = await accounts.adminUpdate(anaId, {
      exibicao: "Ana Maria",
    });
    assert.equal(atualizado.exibicao, "Ana Maria");
    assert.equal(ana.name, "Ana Maria");
    assert.ok(
      ana.caixa.some(
        (message) =>
          message.type === "account:profile" &&
          message.profile.displayName === "Ana Maria",
      ),
    );
  });

  it("changes the login; the old one stops working and the new one enters", async () => {
    const atualizado = await accounts.adminUpdate(anaId, {
      usuario: "ana-maria",
    });
    assert.equal(atualizado.usuario, "ana-maria");
    assert.equal(ana.conta.usuario, "ana-maria");

    const antigo = socket("login-antigo");
    await send(antigo, {
      type: "login",
      username: "ana",
      password: "senha-ana-123",
    });
    assert.equal(last(antigo, "auth-error").message, "Nome ou senha incorretos.");

    const novo = socket("login-novo");
    await send(novo, {
      type: "login",
      username: "ana-maria",
      password: "senha-ana-123",
    });
    assert.equal(last(novo, "auth").profile.userName, "ana-maria");
  });

  it("refuses a login or display name that collides with another account", async () => {
    await assert.rejects(
      () => accounts.adminUpdate(anaId, { usuario: "dono" }),
      /já existe|conflito/i,
    );
    await assert.rejects(
      () => accounts.adminUpdate(donoId, { exibicao: "Ana Maria" }),
      /já existe|conflito/i,
    );
  });

  it("resets the password, kills the old one and closes the account's sockets", async () => {
    const antes = ana.caixa.length;
    await accounts.adminUpdate(anaId, { senha: "nova-senha-456" });

    assert.ok(
      ana.caixa
        .slice(antes)
        .some(
          (message) =>
            message.type === "session-expired" &&
            message.reason === "revoked",
        ),
    );
    assert.ok(logoutCalls.includes("ana"));

    // Still offline: the new login below is a different socket.
    const lista = await accounts.adminList();
    assert.equal(lista.find((user) => user.id === anaId).online, false);

    const velho = socket("senha-velha");
    await send(velho, {
      type: "login",
      username: "ana-maria",
      password: "senha-ana-123",
    });
    assert.equal(last(velho, "auth-error").message, "Nome ou senha incorretos.");

    const novo = socket("senha-nova");
    await send(novo, {
      type: "login",
      username: "ana-maria",
      password: "nova-senha-456",
    });
    assert.ok(last(novo, "auth"));
  });

  it("rejects a short new password", async () => {
    await assert.rejects(
      () => accounts.adminUpdate(anaId, { senha: "123" }),
      /8 caracteres/,
    );
  });
});
