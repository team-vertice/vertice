// O módulo de contas pela sua interface pública: registrar, entrar, JWT,
// convidado, cargos e hierarquia. Banco SQLite em memória, conexões falsas —
// nada aqui depende do servidor HTTP/WebSocket.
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
  [...s.caixa].reverse().find((mensagem) => mensagem.type === tipo);

async function enviar(s, mensagem) {
  const tratou = await modulo.aoMensagem(s, mensagem);
  assert.equal(tratou, true, `mensagem não tratada: ${mensagem.type}`);
  return s.caixa.at(-1);
}

before(async () => {
  pasta = await mkdtemp(join(tmpdir(), "vertice-contas-"));
  modulo = await criarContas({
    conexoes: {
      enviar: (s, mensagem) => s.caixa.push(mensagem),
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

describe("contas e sessões", () => {
  it("a primeira conta registrada vira Dono e recebe JWT", async () => {
    const dono = socket("dono");
    await enviar(dono, {
      type: "register",
      username: "dono",
      password: "senha-boa-123",
    });
    const auth = ultima(dono, "auth");
    assert.ok(auth.acesso);
    assert.equal(auth.perfil.dono, true);
    assert.ok(auth.perfil.permissoes.includes("administrador"));
    assert.equal(ultima(dono, "authenticated").account, true);

    const achado = await modulo.socketPorAcesso(auth.acesso);
    assert.equal(achado, dono);
    assert.equal(dono.name, "dono");
  });

  it("a segunda conta nasce como Membro", async () => {
    const membro = socket("membro");
    await enviar(membro, {
      type: "register",
      username: "marina",
      password: "senha-boa-123",
    });
    const auth = ultima(membro, "auth");
    assert.equal(auth.perfil.dono, false);
    assert.deepEqual(
      auth.perfil.cargos.map((cargo) => cargo.id),
      ["membro"],
    );
    assert.deepEqual(auth.perfil.permissoes, []);
  });

  it("convidado recebe JWT sem cargos e sem refresh", async () => {
    const s = socket("convidado");
    await enviar(s, { type: "guest", name: "visita" });
    const auth = ultima(s, "auth");
    assert.equal(auth.refresh, undefined);
    assert.equal(auth.perfil.convidado, true);
    assert.deepEqual(auth.perfil.permissoes, []);
  });

  it("recusa senha curta e nome repetido sem vazar detalhes", async () => {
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


describe("renovação e cargos", () => {
  it("renova o access token e detecta refresh reutilizado", async () => {
    const s = socket("renova");
    await enviar(s, {
      type: "login",
      username: "marina",
      password: "senha-boa-123",
    });
    const primeira = ultima(s, "auth");
    await enviar(s, { type: "renovar", refresh: primeira.refresh });
    const segunda = ultima(s, "auth");
    assert.notEqual(segunda.refresh, primeira.refresh);

    // Voltar com o refresh antigo é sinal de cópia: a sessão inteira cai.
    await enviar(s, { type: "renovar", refresh: primeira.refresh });
    assert.equal(
      ultima(s, "auth-error")?.message,
      "Sessão expirada. Entre de novo.",
    );
    assert.equal(ultima(s, "sessao-expirada")?.motivo, "reuso");
  });

  it("o Dono cria um cargo e o vê na lista", async () => {
    const dono = sockets.find((s) => s.name === "dono");
    await enviar(dono, {
      type: "cargo:criar",
      nome: "DJ",
      cor: "#c7f277",
      permissoes: ["moderar_chat"],
    });
    const lista = ultima(dono, "cargo:lista");
    const dj = lista.cargos.find((cargo) => cargo.nome === "DJ");
    assert.ok(dj);
    assert.deepEqual(dj.permissoes, ["moderar_chat"]);
  });

  it("o Dono atribui o cargo e o membro recebe o perfil novo na hora", async () => {
    const dono = sockets.find((s) => s.name === "dono");
    const marina = sockets.find((s) => s.name === "marina");
    const lista = ultima(dono, "cargo:lista");
    const dj = lista.cargos.find((cargo) => cargo.nome === "DJ");
    await enviar(dono, {
      type: "membro:atribuir",
      contaId: marina.conta.id,
      cargoId: dj.id,
    });
    const perfil = ultima(marina, "conta:perfil");
    assert.ok(perfil.perfil.permissoes.includes("moderar_chat"));
    assert.equal(perfil.perfil.cargos[0].nome, "DJ");
    assert.equal(modulo.pode(marina, "moderar_chat"), true);
  });

  it("quem não tem permissão recebe conta:erro, não silêncio", async () => {
    const marina = sockets.find((s) => s.name === "marina");
    await enviar(marina, {
      type: "cargo:criar",
      nome: "Invasor",
      cor: "#ffffff",
      permissoes: ["administrador"],
    });
    const erro = ultima(marina, "conta:erro");
    assert.equal(erro.codigo, "permissao");
    assert.equal(
      ultima(marina, "cargo:lista").cargos.some((c) => c.nome === "Invasor"),
      false,
    );
  });

  it("a hierarquia impede editar cargo no próprio nível", async () => {
    const dono = sockets.find((s) => s.name === "dono");
    const marina = sockets.find((s) => s.name === "marina");
    const lista = ultima(dono, "cargo:lista");
    const admin = lista.cargos.find((cargo) => cargo.nome === "Administrador");
    await enviar(dono, {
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

  it("logout derruba a sessão e o JWT deixa de servir", async () => {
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

  it("o Dono edita, reordena e apaga um cargo", async () => {
    const dono = sockets.find((s) => s.name === "dono");
    let lista = ultima(dono, "cargo:lista");
    const dj = lista.cargos.find((cargo) => cargo.nome === "DJ");
    await enviar(dono, {
      type: "cargo:editar",
      id: dj.id,
      nome: "DJ residente",
      cor: "#f0c674",
    });
    lista = ultima(dono, "cargo:lista");
    const editado = lista.cargos.find((cargo) => cargo.id === dj.id);
    assert.equal(editado.nome, "DJ residente");
    assert.equal(editado.cor, "#f0c674");

    await enviar(dono, {
      type: "cargo:reordenar",
      ids: [dj.id, ...lista.cargos.filter((c) => c.id !== dj.id).map((c) => c.id)],
    });
    lista = ultima(dono, "cargo:lista");
    assert.equal(lista.cargos[0].id, dj.id);

    await enviar(dono, { type: "cargo:remover", id: dj.id });
    lista = ultima(dono, "cargo:lista");
    assert.equal(lista.cargos.some((cargo) => cargo.id === dj.id), false);
  });
});
