// Convidados desligados: o servidor pede conta e a capacidade avisa o cliente
// para esconder a aba de nome temporário.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { criarContas } from "./index.js";

let pasta;
let modulo;

before(async () => {
  pasta = await mkdtemp(join(tmpdir(), "vertice-sem-convidados-"));
  modulo = await criarContas({
    conexoes: {
      enviar: (socket, mensagem) => socket.caixa.push(mensagem),
      todos: () => [],
      aoDeslogar() {},
    },
    dados: pasta,
    arquivoDoBanco: ":memory:",
    segredo: "segredo-de-teste-com-mais-de-32-caracteres",
    convidados: false,
  });
});

after(async () => {
  await modulo.encerrar();
  await rm(pasta, { recursive: true, force: true });
});

describe("convidados desligados", () => {
  it("a capacidade diz que não há convidados", () => {
    assert.equal(modulo.capacidades.convidados, false);
  });

  it("guest recebe auth-error em vez de sessão", async () => {
    const caixa = [];
    const socket = {
      id: "s1",
      ip: "127.0.0.1",
      name: null,
      caixa,
      readyState: 1,
    };
    assert.equal(
      await modulo.aoMensagem(socket, { type: "guest", name: "visita" }),
      true,
    );
    assert.match(caixa.at(-1).message, /pede uma conta/i);
    assert.equal(socket.name, null);
  });
});
