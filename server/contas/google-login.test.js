// Login Google de ponta a ponta dentro do módulo, com verificador injetado:
// nonce de uso único, criação de conta na primeira vez e reuso na segunda.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { criarContas } from "./index.js";

const SEGREDO = "teste-de-segredo-com-mais-de-32-caracteres";
let pasta;
let modulo;

function socket(nome) {
  return { id: nome, ip: "127.0.0.1", name: null, caixa: [], readyState: 1 };
}

const ultima = (s, tipo) =>
  [...s.caixa].reverse().find((mensagem) => mensagem.type === tipo);

async function enviar(s, mensagem) {
  assert.equal(await modulo.aoMensagem(s, mensagem), true);
  return s.caixa.at(-1);
}

before(async () => {
  pasta = await mkdtemp(join(tmpdir(), "vertice-google-"));
  modulo = await criarContas({
    conexoes: {
      enviar: (s, mensagem) => s.caixa.push(mensagem),
      todos: () => [],
      aoDeslogar: () => {},
    },
    dados: pasta,
    arquivoDoBanco: ":memory:",
    segredo: SEGREDO,
    googleClientId: "cliente-de-teste.apps.googleusercontent.com",
    googleVerificador: async (credencial, { nonceEsperado }) => {
      if (credencial !== "credencial-valida") throw new Error("inválida");
      if (!String(nonceEsperado).startsWith("nonce-de-teste-"))
        throw new Error("nonce");
      return {
        sujeito: "google-123",
        email: "gabi@exemplo.com",
        nome: "Gabi",
      };
    },
  });
});

after(async () => {
  await modulo.encerrar();
  await rm(pasta, { recursive: true, force: true });
});

describe("login Google", () => {
  let contaId;

  it("registra o nonce e cria a conta na primeira entrada", async () => {
    const s = socket("google-1");
    await enviar(s, {
      type: "google:desafio",
      nonce: "nonce-de-teste-123456",
    });
    assert.equal(
      ultima(s, "google:desafio").desafio,
      "nonce-de-teste-123456",
    );

    await enviar(s, {
      type: "login:google",
      credencial: "credencial-valida",
      desafio: "nonce-de-teste-123456",
    });
    const auth = ultima(s, "auth");
    assert.equal(auth.perfil.email, "gabi@exemplo.com");
    assert.equal(auth.perfil.usuario, "gabi");
    assert.ok(auth.perfil.id);
    assert.equal(s.name, "gabi");
    contaId = auth.perfil.id;
  });

  it("a segunda entrada reusa a mesma conta", async () => {
    const s = socket("google-2");
    await enviar(s, {
      type: "google:desafio",
      nonce: "nonce-de-teste-654321",
    });
    await enviar(s, {
      type: "login:google",
      credencial: "credencial-valida",
      desafio: "nonce-de-teste-654321",
    });
    const auth = ultima(s, "auth");
    assert.equal(auth.perfil.id, contaId);
  });

  it("não aceita reutilizar o mesmo nonce", async () => {
    const s = socket("google-3");
    await enviar(s, {
      type: "google:desafio",
      nonce: "nonce-de-teste-999999",
    });
    await enviar(s, {
      type: "login:google",
      credencial: "credencial-valida",
      desafio: "nonce-de-teste-999999",
    });
    await enviar(s, {
      type: "login:google",
      credencial: "credencial-valida",
      desafio: "nonce-de-teste-999999",
    });
    assert.equal(
      ultima(s, "auth-error").message.includes("Google"),
      true,
    );
  });
});
