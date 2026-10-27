// Idioma preferido da conta pela interface pública do módulo de contas:
// nasce nulo (herda o padrão da instância), grava a escolha e volta no perfil.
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

async function registrar(nome) {
  const s = socket(nome);
  await enviar(s, {
    type: "register",
    username: nome,
    password: "senha-boa-123",
  });
  return { s, auth: ultima(s, "auth") };
}

before(async () => {
  pasta = await mkdtemp(join(tmpdir(), "vertice-idioma-"));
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

describe("idioma da conta", () => {
  it("nasce nulo: a conta herda o padrão da instância", async () => {
    const { auth } = await registrar("ana");
    assert.equal(auth.perfil.idioma, null);
  });

  it("grava a escolha e devolve o perfil atualizado", async () => {
    const { s, auth } = await registrar("bruno");

    await enviar(s, { type: "conta:idioma", idioma: "en" });

    const perfil = ultima(s, "conta:perfil");
    assert.equal(perfil.perfil.idioma, "en");

    // Outro socket da mesma conta (outro aparelho) vê a escolha ao entrar.
    const outro = socket("bruno-outro");
    await enviar(outro, { type: "autenticar", token: auth.acesso });
    assert.equal(ultima(outro, "authenticated").perfil.idioma, "en");
  });

  it("recusa idioma fora da lista", async () => {
    const { s } = await registrar("carla");

    await enviar(s, { type: "conta:idioma", idioma: "fr" });

    const erro = ultima(s, "conta:erro");
    assert.match(erro.message, /Idioma inválido/);
    assert.equal(erro.origem, "conta:idioma");
  });
});
