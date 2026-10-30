// The accounts module through its public interface: register, sign in, JWT, guest, roles and
// hierarchy. SQLite database in memory, fake connections — nothing here depends on the server
// HTTP/WebSocket.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { criarContas } from "./index.js";

const SEGREDO = "teste-de-segredo-com-mais-de-32-caracteres";
let pasta;
let modulo;
const sockets = [];

function socket(nome = "socket") {
  const s = {
    id: nome,
    ip: "127.0.0.1",
    name: null,
    caixa: [],
    readyState: 1,
  };
  sockets.push(s);
  return s;
}

const ultima = (s, tipo) =>
  [...s.caixa].reverse().find((message) => message.type === tipo);

async function enviar(s, message) {
  const tratou = await modulo.aoMensagem(s, message);
  assert.equal(tratou, true, `mensagem não tratada: ${message.type}`);
  return s.caixa.at(-1);
}

before(async () => {
  pasta = await mkdtemp(join(tmpdir(), "vertice-contas-"));
  modulo = await criarContas({
    conexoes: {
      enviar: (s, message) => s.caixa.push(message),
      todos: () => sockets.filter((s) => s.name),
      aoDeslogar: () => {},
    },
    dados: pasta,
    arquivoDoBanco: ":memory:",
    segredo: SEGREDO,
    senhaMinima: 8,
  });
});

after(async () => {
  await modulo.encerrar();
  await rm(pasta, { recursive: true, force: true });
});

describe("accounts and sessions", () => {
  it("the first registered account becomes Owner and receives a JWT", async () => {
    const owner = socket("dono");
    await enviar(owner, {
      type: "register",
      username: "dono",
      password: "senha-boa-123",
    });
    const auth = ultima(owner, "auth");
    assert.ok(auth.acesso);
    assert.equal(auth.perfil.dono, true);
    assert.ok(auth.perfil.permissoes.includes("administrador"));
    assert.equal(ultima(owner, "authenticated").account, true);

    const achado = await modulo.socketPorAcesso(auth.acesso);
    assert.equal(achado, owner);
    assert.equal(owner.name, "dono");
  });

  it("the second account starts as Member", async () => {
    const member = socket("membro");
    await enviar(member, {
      type: "register",
      username: "marina",
      password: "senha-boa-123",
    });
    const auth = ultima(member, "auth");
    assert.equal(auth.perfil.dono, false);
    assert.deepEqual(
      auth.perfil.cargos.map((role) => role.id),
      ["membro"],
    );
    assert.deepEqual(auth.perfil.permissoes, []);
  });

  it("a guest receives a JWT without roles and without refresh", async () => {
    const s = socket("convidado");
    await enviar(s, { type: "guest", name: "visita" });
    const auth = ultima(s, "auth");
    assert.equal(auth.refresh, undefined);
    assert.equal(auth.perfil.convidado, true);
    assert.deepEqual(auth.perfil.permissoes, []);
  });

  it("rejects a short password and a repeated name without leaking details", async () => {
    const s = socket("curta");
    await enviar(s, { type: "register", username: "ana", password: "123" });
    assert.match(ultima(s, "auth-error").message, /8 caracteres/);

    const t = socket("repetido");
    await enviar(t, {
      type: "register",
      username: "dono",
      password: "senha-boa-123",
    });
    assert.equal(
      ultima(t, "auth-error").message,
      "Essa conta já existe nesta instância.",
    );

    const u = socket("errado");
    await enviar(u, {
      type: "login",
      username: "dono",
      password: "senha-errada",
    });
    assert.equal(ultima(u, "auth-error").message, "Nome ou senha incorretos.");
  });
});


describe("renewal and roles", () => {
  it("renova o access token e detecta refresh reutilizado", async () => {
    const s = socket("renova");
    await enviar(s, {
      type: "login",
      username: "marina",
      password: "senha-boa-123",
    });
    const primeira = ultima(s, "auth");
    await enviar(s, { type: "renovar", refresh: primeira.refresh });
    const second = ultima(s, "auth");
    assert.notEqual(second.refresh, primeira.refresh);

    // Returning with the old refresh is a sign of copying: the entire session crashes.
    await enviar(s, { type: "renovar", refresh: primeira.refresh });
    assert.equal(
      ultima(s, "auth-error")?.message,
      "Sessão expirada. Entre de novo.",
    );
    assert.equal(ultima(s, "sessao-expirada")?.motivo, "reuso");
  });

  it("the Owner creates a role and sees it in the list", async () => {
    const owner = sockets.find((s) => s.name === "dono");
    await enviar(owner, {
      type: "cargo:criar",
      nome: "DJ",
      cor: "#c7f277",
      permissoes: ["moderar_chat"],
    });
    const list = ultima(owner, "cargo:lista");
    const dj = list.cargos.find((role) => role.nome === "DJ");
    assert.ok(dj);
    assert.deepEqual(dj.permissoes, ["moderar_chat"]);
  });

  it("the Owner assigns the role and the member receives the new profile immediately", async () => {
    const owner = sockets.find((s) => s.name === "dono");
    const marina = sockets.find((s) => s.name === "marina");
    const list = ultima(owner, "cargo:lista");
    const dj = list.cargos.find((role) => role.nome === "DJ");
    await enviar(owner, {
      type: "membro:atribuir",
      contaId: marina.conta.id,
      cargoId: dj.id,
    });
    const perfil = ultima(marina, "conta:perfil");
    assert.ok(perfil.perfil.permissoes.includes("moderar_chat"));
    assert.equal(perfil.perfil.cargos[0].nome, "DJ");
    assert.equal(modulo.pode(marina, "moderar_chat"), true);
  });

  it("those without permission receive conta:erro, not silence", async () => {
    const marina = sockets.find((s) => s.name === "marina");
    await enviar(marina, {
      type: "cargo:criar",
      nome: "Invasor",
      cor: "#ffffff",
      permissoes: ["administrador"],
    });
    const error = ultima(marina, "conta:erro");
    assert.equal(error.codigo, "permissao");
    assert.equal(
      ultima(marina, "cargo:lista").cargos.some((c) => c.nome === "Invasor"),
      false,
    );
  });

  it("hierarchy prevents editing a role at your own level", async () => {
    const owner = sockets.find((s) => s.name === "dono");
    const marina = sockets.find((s) => s.name === "marina");
    const list = ultima(owner, "cargo:lista");
    const admin = list.cargos.find((role) => role.nome === "Administrador");
    await enviar(owner, {
      type: "membro:atribuir",
      contaId: marina.conta.id,
      cargoId: admin.id,
    });
    await enviar(marina, {
      type: "cargo:editar",
      id: admin.id,
      nome: "Administrador 2",
    });
    assert.equal(ultima(marina, "conta:erro").codigo, "hierarquia");
  });

  it("logout drops the session and the JWT stops working", async () => {
    const s = socket("sai");
    await enviar(s, {
      type: "login",
      username: "marina",
      password: "senha-boa-123",
    });
    const auth = ultima(s, "auth");
    await enviar(s, { type: "logout" });
    assert.equal(ultima(s, "deslogado")?.type, "deslogado");
    assert.equal(await modulo.socketPorAcesso(auth.acesso), null);
  });

  it("the Owner edits, reorders and deletes a role", async () => {
    const owner = sockets.find((s) => s.name === "dono");
    let list = ultima(owner, "cargo:lista");
    const dj = list.cargos.find((role) => role.nome === "DJ");
    await enviar(owner, {
      type: "cargo:editar",
      id: dj.id,
      nome: "DJ residente",
      cor: "#f0c674",
    });
    list = ultima(owner, "cargo:lista");
    const editado = list.cargos.find((role) => role.id === dj.id);
    assert.equal(editado.nome, "DJ residente");
    assert.equal(editado.cor, "#f0c674");

    await enviar(owner, {
      type: "cargo:reordenar",
      ids: [dj.id, ...list.cargos.filter((c) => c.id !== dj.id).map((c) => c.id)],
    });
    list = ultima(owner, "cargo:lista");
    assert.equal(list.cargos[0].id, dj.id);

    await enviar(owner, { type: "cargo:remover", id: dj.id });
    list = ultima(owner, "cargo:lista");
    assert.equal(list.cargos.some((role) => role.id === dj.id), false);
  });
});
