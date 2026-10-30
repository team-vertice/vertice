// File storage contract: the same set of tests applies to the disk and to the MinIO. The rest
// of the chat only knows these three functions, so passing here is what guarantees that
// switching from one to the other doesn't break anything.
import { strict as assert } from "node:assert";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import { after, describe, it } from "node:test";
import { FileTooLarge, createDiskStorage } from "./storage.js";
import { createS3Storage } from "./storage-s3.js";

const stream = (content) => Readable.from([Buffer.from(content)]);

function contract(name, setup) {
  describe(name, () => {
    it("stores, returns and deletes", async () => {
      const { armazenamento: storage } = await setup();
      const { id, tamanho: size } = await storage.save(stream("conteúdo"), 1024);
      assert.equal(size, Buffer.byteLength("conteúdo"));
      const open = await storage.open(id);
      assert.equal(open.tamanho, size);
      assert.equal(await text(open.fluxo), "conteúdo");
      await storage.delete(id);
      await assert.rejects(() => storage.open(id));
    });

    it("above the limit it refuses and leaves no leftovers", async () => {
      const { armazenamento: storage, restantes: remaining } = await setup();
      const before = await remaining();
      await assert.rejects(
        () => storage.save(stream("x".repeat(2000)), 1000),
        FileTooLarge,
      );
      assert.deepEqual(await remaining(), before);
    });

    it("returns only a slice, and reports the full size", async () => {
      const { armazenamento: storage } = await setup();
      const { id } = await storage.save(stream("0123456789"), 100);
      assert.equal(await storage.size(id), 10);
      assert.equal(await text((await storage.open(id, { start: 2, end: 5 })).fluxo), "2345");
      assert.equal(await text((await storage.open(id, { start: 7 })).fluxo), "789");
      await storage.delete(id);
    });

    it("lists what it stores", async () => {
      const { armazenamento: storage } = await setup();
      const { id } = await storage.save(stream("a"), 10);
      const ids = [];
      for await (const storedItem of storage.list()) ids.push(storedItem);
      assert.ok(ids.includes(id));
      await storage.delete(id);
    });

    it("deleting what does not exist is not an error", async () => {
      const { armazenamento: storage } = await setup();
      await storage.delete("00000000-0000-4000-8000-000000000000");
    });
  });
}

const folders = [];
contract("armazenamento em disco", async () => {
  const folder = await mkdtemp(join(tmpdir(), "vertice-arq-"));
  folders.push(folder);
  return {
    armazenamento: createDiskStorage(folder),
    restantes: async () => (await readdir(join(folder, "arquivos")).catch(() => [])).sort(),
  };
});
after(() => Promise.all(folders.map((p) => rm(p, { recursive: true, force: true }))));

// With these variables, the same contract runs against a real MinIO, in a test's own prefix.
const S3 = process.env.VERTICE_TESTE_S3_ENDPOINT;
if (S3) {
  const prefix = `teste-${Date.now()}/`;
  const options = {
    endpoint: S3,
    bucket: process.env.VERTICE_TESTE_S3_BUCKET || "vertice",
    usuario: process.env.VERTICE_TESTE_S3_USUARIO,
    senha: process.env.VERTICE_TESTE_S3_SENHA,
    prefixo: prefix,
  };
  contract("armazenamento no MinIO", async () => {
    const storage = createS3Storage(options);
    const remaining = async () => {
      const ids = [];
      for await (const id of storage.list()) ids.push(id);
      return ids.sort();
    };
    return { armazenamento: storage, restantes: remaining };
  });
}
