// Room persistence: round trip through the database without going through the server.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { createRoomPersistence } from "./persistence.js";

let folder;
let database;

before(async () => {
  folder = mkdtempSync(join(tmpdir(), "vertice-salas-banco-"));
  database = await createRoomPersistence({ dataDir: folder });
});

after(async () => {
  await database.close();
  rmSync(folder, { recursive: true, force: true });
});

describe("persistence of rooms", () => {
  it("saves and returns name, password, Owner, permissions and temporary mode", async () => {
    await database.save({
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

    const [room] = await database.list();
    assert.equal(room.code, "TESTE");
    assert.equal(room.name, "Sala de Teste");
    assert.equal(room.description, "sala com senha · temporária");
    assert.equal(room.icon, "🔒");
    assert.equal(room.owner, "conta-1");
    assert.equal(room.temporaria, true);
    assert.equal(room.permanente, false);
    assert.equal(room.criadaEm, 1234);
    assert.equal(room.senha.sal.toString(), "sal-de-teste");
    assert.equal(room.senha.chave.toString(), "chave-secreta");
    assert.deepEqual(room.permissoes, { "@all": { conversar: "negar" } });
  });

  it("only updates what was entered", async () => {
    await database.update("TESTE", { permissoes: { "@all": { acessar: "negar" } } });
    const [room] = await database.list();
    assert.deepEqual(room.permissoes, { "@all": { acessar: "negar" } });
    assert.equal(room.name, "Sala de Teste");
    assert.equal(room.senha.sal.toString(), "sal-de-teste");
  });

  it("delete a room", async () => {
    await database.delete("TESTE");
    assert.deepEqual(await database.list(), []);
  });
});
