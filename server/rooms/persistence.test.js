// Room persistence: round trip through the database without going through the server.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { criarPersistenciaDeSalas } from "./persistence.js";

let pasta;
let banco;

before(async () => {
  pasta = mkdtempSync(join(tmpdir(), "vertice-salas-banco-"));
  banco = await criarPersistenciaDeSalas({ dados: pasta });
});

after(async () => {
  await banco.encerrar();
  rmSync(pasta, { recursive: true, force: true });
});

describe("persistence of rooms", () => {
  it("saves and returns name, password, Owner, permissions and temporary mode", async () => {
    await banco.salvar({
      code: "TESTE",
      name: "Sala de Teste",
      description: "sala com senha · temporária",
      icon: "🔒",
      senha: { sal: Buffer.from("sal-de-teste"), chave: Buffer.from("chave-secreta") },
      owner: "conta-1",
      permanente: false,
      temporaria: true,
      permissoes: { "@all": { conversar: "negar" } },
      criadaEm: 1234,
    });

    const [sala] = await banco.listar();
    assert.equal(sala.code, "TESTE");
    assert.equal(sala.name, "Sala de Teste");
    assert.equal(sala.description, "sala com senha · temporária");
    assert.equal(sala.icon, "🔒");
    assert.equal(sala.owner, "conta-1");
    assert.equal(sala.temporaria, true);
    assert.equal(sala.permanente, false);
    assert.equal(sala.criadaEm, 1234);
    assert.equal(sala.senha.sal.toString(), "sal-de-teste");
    assert.equal(sala.senha.chave.toString(), "chave-secreta");
    assert.deepEqual(sala.permissoes, { "@all": { conversar: "negar" } });
  });

  it("only updates what was entered", async () => {
    await banco.atualizar("TESTE", { permissoes: { "@all": { acessar: "negar" } } });
    const [sala] = await banco.listar();
    assert.deepEqual(sala.permissoes, { "@all": { acessar: "negar" } });
    assert.equal(sala.name, "Sala de Teste");
    assert.equal(sala.senha.sal.toString(), "sal-de-teste");
  });

  it("delete a room", async () => {
    await banco.apagar("TESTE");
    assert.deepEqual(await banco.listar(), []);
  });
});
