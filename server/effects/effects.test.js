// Where effect audio lives: in the database (no storage) or in MinIO.
// The storage here is an in-memory one with the same interface as disk and S3.
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { after, describe, it } from "node:test";
import { createEffects } from "./index.js";

function memoryStorage() {
  const objects = new Map();
  return {
    objects,
    async save(stream) {
      const id = randomUUID();
      const bytes = await buffer(stream);
      objects.set(id, bytes);
      return { id, tamanho: bytes.length };
    },
    async open(id) {
      const bytes = objects.get(id);
      if (!bytes) throw new Error("does not exist");
      return { fluxo: Readable.from([bytes]), tamanho: bytes.length };
    },
    async delete(id) {
      objects.delete(id);
    },
  };
}

const folders = [];
after(() => Promise.all(folders.map((p) => rm(p, { recursive: true, force: true }))));

async function setup({ storage, folder } = {}) {
  const data = folder ?? (await mkdtemp(join(tmpdir(), "vertice-efeitos-teste-")));
  if (!folder) folders.push(data);
  const sent = [];
  const socket = { id: "s1", name: "ana" };
  const rooms = {
    socketByToken: (t) => (t === "tok" ? socket : null),
    send: (_s, m) => sent.push(m),
    roomOf: () => "SALA",
    members: () => [socket],
  };
  const effects = await createEffects({ rooms, all: () => [socket], dataDir: data, storage });
  const http = createServer((p, r) => effects.onHttp(p, r).then((tratou) => tratou || r.writeHead(404).end()));
  await new Promise((ok) => http.listen(0, ok));
  const base = `http://127.0.0.1:${http.address().port}`;
  const create = (audio = Buffer.from("audio-falso")) =>
    fetch(`${base}/efeitos`, {
      method: "POST",
      headers: { Authorization: "Bearer tok", "Content-Type": "application/json" },
      body: JSON.stringify({ texto: "oi", icone: "🔔", mime: "audio/webm", audio: audio.toString("base64") }),
    });
  const close = async () => {
    http.closeAllConnections();
    http.close();
    await effects.close();
  };
  return { effects, base, create, sentMessages: sent, close, dataDir: data };
}

describe("effects with MinIO", () => {
  it("the audio goes to storage, not to the database", async () => {
    const storage = memoryStorage();
    const { create, base, close, effects } = await setup({ storage });
    const response = await create(Buffer.from("conteudo-do-efeito"));
    assert.equal(response.status, 201);
    const { efeito: effect } = await response.json();
    assert.equal(storage.objects.size, 1);
    assert.equal([...storage.objects.values()][0].toString(), "conteudo-do-efeito");

    const audio = await fetch(`${base}/efeitos/${effect.id}`);
    assert.equal(audio.status, 200);
    assert.equal(audio.headers.get("content-type"), "audio/webm");
    assert.equal(Buffer.from(await audio.arrayBuffer()).toString(), "conteudo-do-efeito");
    assert.equal((await effects.list()).length, 1);
    await close();
  });

  it("removing also deletes the object", async () => {
    const storage = memoryStorage();
    const { create, effects, close } = await setup({ storage });
    const { efeito: effect } = await (await create()).json();
    const socket = { id: "s1", name: "ana" };
    await effects.aoMensagem(socket, { type: "efeito:remover", id: effect.id });
    assert.equal(storage.objects.size, 0);
    assert.equal((await effects.list()).length, 0);
    await close();
  });

  it("a missing object in storage responds 404, without bringing down the server", async () => {
    const storage = memoryStorage();
    const { create, base, close } = await setup({ storage });
    const { efeito: effect } = await (await create()).json();
    storage.objects.clear();
    const audio = await fetch(`${base}/efeitos/${effect.id}`);
    assert.equal(audio.status, 404);
    await close();
  });

  it("old effects (audio in the database) migrate to storage on startup", async () => {
    const folder = await mkdtemp(join(tmpdir(), "vertice-efeitos-migra-"));
    folders.push(folder);
    // Before: without storage, audio lives in the database.
    const before = await setup({ folder });
    const { efeito: effect } = await (await before.create(Buffer.from("antigo"))).json();
    await before.close();

    // After: the same database, now with storage.
    const storage = memoryStorage();
    const afterStartup = await setup({ folder, storage });
    await afterStartup.effects.audioMigration;
    assert.equal(storage.objects.size, 1);
    assert.equal([...storage.objects.values()][0].toString(), "antigo");
    const audio = await fetch(`${afterStartup.base}/efeitos/${effect.id}`);
    assert.equal(Buffer.from(await audio.arrayBuffer()).toString(), "antigo");
    // A second startup does not duplicate.
    await afterStartup.effects.audioMigration;
    assert.equal(storage.objects.size, 1);
    await afterStartup.close();
  });
});

describe("efeitos sem MinIO", () => {
  it("keeps storing the audio in the database", async () => {
    const { create, base, close } = await setup();
    const { efeito: effect } = await (await create(Buffer.from("no-banco"))).json();
    const audio = await fetch(`${base}/efeitos/${effect.id}`);
    assert.equal(Buffer.from(await audio.arrayBuffer()).toString(), "no-banco");
    await close();
  });
});
