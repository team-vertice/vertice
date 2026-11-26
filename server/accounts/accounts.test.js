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
    assert.ok(auth.acesso);
    assert.equal(auth.perfil.dono, true);
    assert.ok(auth.perfil.permissoes.includes("administrador"));
    assert.equal(last(owner, "authenticated").account, true);

    const found = await accountsModule.socketByAccess(auth.acesso);
    assert.equal(found, owner);
    assert.equal(owner.name, "dono");
    assert.deepEqual(accountsModule.mainRoleOf(auth.perfil.id), {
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
    assert.equal(auth.perfil.dono, false);
    assert.deepEqual(
      auth.perfil.cargos.map((role) => role.id),
      ["membro"],
    );
    assert.deepEqual(auth.perfil.permissoes, []);
  });

  it("a guest receives a JWT without roles and without refresh", async () => {
    const s = socket("convidado");
    await send(s, { type: "guest", name: "visita" });
    const auth = last(s, "auth");
    assert.equal(auth.refresh, undefined);
    assert.equal(auth.perfil.convidado, true);
    assert.deepEqual(auth.perfil.permissoes, []);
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
    await send(s, { type: "renovar", refresh: first.refresh });
    const second = last(s, "auth");
    assert.notEqual(second.refresh, first.refresh);

    // Returning with the old refresh is a sign of copying: the entire session crashes.
    await send(s, { type: "renovar", refresh: first.refresh });
    assert.equal(
      last(s, "auth-error")?.message,
      "Sessão expirada. Entre de novo.",
    );
    assert.equal(last(s, "sessao-expirada")?.motivo, "reuso");
  });

  it("the Owner creates a role and sees it in the list", async () => {
    const owner = sockets.find((s) => s.name === "dono");
    await send(owner, {
      type: "cargo:criar",
      nome: "DJ",
      cor: "#c7f277",
      permissoes: ["moderar_chat"],
    });
    const list = last(owner, "cargo:lista");
    const dj = list.cargos.find((role) => role.nome === "DJ");
    assert.ok(dj);
    assert.deepEqual(dj.permissoes, ["moderar_chat"]);
  });

  it("the Owner assigns the role and the member receives the new profile immediately", async () => {
    const owner = sockets.find((s) => s.name === "dono");
    const marina = sockets.find((s) => s.name === "marina");
    const list = last(owner, "cargo:lista");
    const dj = list.cargos.find((role) => role.nome === "DJ");
    await send(owner, {
      type: "membro:atribuir",
      contaId: marina.conta.id,
      cargoId: dj.id,
    });
    const profile = last(marina, "conta:perfil");
    assert.ok(profile.perfil.permissoes.includes("moderar_chat"));
    assert.equal(profile.perfil.cargos[0].nome, "DJ");
    assert.equal(accountsModule.can(marina, "moderar_chat"), true);
  });

  it("those without permission receive conta:erro, not silence", async () => {
    const marina = sockets.find((s) => s.name === "marina");
    await send(marina, {
      type: "cargo:criar",
      nome: "Invasor",
      cor: "#ffffff",
      permissoes: ["administrador"],
    });
    const error = last(marina, "conta:erro");
    assert.equal(error.codigo, "permissao");
    assert.equal(
      last(marina, "cargo:lista").cargos.some((c) => c.nome === "Invasor"),
      false,
    );
  });

  it("hierarchy prevents editing a role at your own level", async () => {
    const owner = sockets.find((s) => s.name === "dono");
    const marina = sockets.find((s) => s.name === "marina");
    const list = last(owner, "cargo:lista");
    const admin = list.cargos.find((role) => role.nome === "Administrador");
    await send(owner, {
      type: "membro:atribuir",
      contaId: marina.conta.id,
      cargoId: admin.id,
    });
    await send(marina, {
      type: "cargo:editar",
      id: admin.id,
      nome: "Administrador 2",
    });
    assert.equal(last(marina, "conta:erro").codigo, "hierarquia");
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
    assert.equal(last(s, "deslogado")?.type, "deslogado");
    assert.equal(await accountsModule.socketByAccess(auth.acesso), null);
  });

  it("the Owner edits, reorders and deletes a role", async () => {
    const owner = sockets.find((s) => s.name === "dono");
    let list = last(owner, "cargo:lista");
    const dj = list.cargos.find((role) => role.nome === "DJ");
    await send(owner, {
      type: "cargo:editar",
      id: dj.id,
      nome: "DJ residente",
      cor: "#f0c674",
    });
    list = last(owner, "cargo:lista");
    const edited = list.cargos.find((role) => role.id === dj.id);
    assert.equal(edited.nome, "DJ residente");
    assert.equal(edited.cor, "#f0c674");

    await send(owner, {
      type: "cargo:reordenar",
      ids: [dj.id, ...list.cargos.filter((c) => c.id !== dj.id).map((c) => c.id)],
    });
    list = last(owner, "cargo:lista");
    assert.equal(list.cargos[0].id, dj.id);

    await send(owner, { type: "cargo:remover", id: dj.id });
    list = last(owner, "cargo:lista");
    assert.equal(list.cargos.some((role) => role.id === dj.id), false);
  });
});
