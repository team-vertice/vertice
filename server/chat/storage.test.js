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
      const { storage: storage } = await setup();
      const { id, size } = await storage.save(stream("content"), 1024);
      assert.equal(size, Buffer.byteLength("content"));
      const open = await storage.open(id);
      assert.equal(open.size, size);
      assert.equal(await text(open.stream), "content");
      await storage.delete(id);
      await assert.rejects(() => storage.open(id));
    });

    it("above the limit it refuses and leaves no leftovers", async () => {
      const { storage: storage, remaining: remaining } = await setup();
      const before = await remaining();
      await assert.rejects(
        () => storage.save(stream("x".repeat(2000)), 1000),
        FileTooLarge,
      );
      assert.deepEqual(await remaining(), before);
    });

    it("returns only a slice, and reports the full size", async () => {
      const { storage: storage } = await setup();
      const { id } = await storage.save(stream("0123456789"), 100);
      assert.equal(await storage.size(id), 10);
      assert.equal(await text((await storage.open(id, { start: 2, end: 5 })).stream), "2345");
      assert.equal(await text((await storage.open(id, { start: 7 })).stream), "789");
      await storage.delete(id);
    });

    it("lists what it stores", async () => {
      const { storage: storage } = await setup();
      const { id } = await storage.save(stream("a"), 10);
      const ids = [];
      for await (const storedItem of storage.list()) ids.push(storedItem);
      assert.ok(ids.includes(id));
      await storage.delete(id);
    });

    it("deleting what does not exist is not an error", async () => {
      const { storage: storage } = await setup();
      await storage.delete("00000000-0000-4000-8000-000000000000");
    });
  });
}

const folders = [];
contract("disk storage", async () => {
  const folder = await mkdtemp(join(tmpdir(), "vertice-arq-"));
  folders.push(folder);
  return {
    storage: createDiskStorage(folder),
    remaining: async () => (await readdir(join(folder, "arquivos")).catch(() => [])).sort(),
  };
});
after(() => Promise.all(folders.map((p) => rm(p, { recursive: true, force: true }))));

// With these variables, the same contract runs against a real MinIO, in a test's own prefix.
const S3 = process.env.VERTICE_TESTE_S3_ENDPOINT;
if (S3) {
  const prefix = `test-${Date.now()}/`;
  const options = {
    endpoint: S3,
    bucket: process.env.VERTICE_TESTE_S3_BUCKET || "vertice",
    user: process.env.VERTICE_TESTE_S3_USUARIO,
    password: process.env.VERTICE_TESTE_S3_SENHA,
    prefix: prefix,
  };
  contract("MinIO storage", async () => {
    const storage = createS3Storage(options);
    const remaining = async () => {
      const ids = [];
      for await (const id of storage.list()) ids.push(id);
      return ids.sort();
    };
    return { storage: storage, remaining: remaining };
  });
}
