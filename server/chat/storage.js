// Chat files on disk. The interface (save, size, open, delete, list) is everything
// the rest of the chat knows: storing them elsewhere means swapping this file.
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, mkdirSync } from "node:fs";
import { readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

export class FileTooLarge extends Error {}

/**
 * Counts a stream while it passes and fails with FileTooLarge as soon as it
 * crosses the limit. Disk and S3 uploads use the same counter.
 */
export function createByteCounter(byteLimit) {
  let size = 0;
  const counter = new Transform({
    transform(chunk, _encoding, next) {
      size += chunk.length;
      if (size > byteLimit) next(new FileTooLarge());
      else next(null, chunk);
    },
  });
  return { counter, size: () => size };
}

export function createDiskStorage(folder) {
  const root = join(folder, "arquivos");
  mkdirSync(root, { recursive: true });
  // The id is always a UUID generated here: nothing coming from outside becomes a path.
  const path = (id) => join(root, id);

  return {
    /**
     * Writes the stream without holding the file in memory. If it exceeds the
     * limit, it stops midway and leaves no leftovers. Only when complete does the
     * file get its final name. The declared size (third argument of the interface)
     * is not used here: disk writes in streaming anyway.
     */
    async save(stream, byteLimit) {
      const id = randomUUID();
      const partial = `${path(id)}.parcial`;
      const { counter, size } = createByteCounter(byteLimit);
      try {
        await pipeline(stream, counter, createWriteStream(partial));
        await rename(partial, path(id));
      } catch (cause) {
        await rm(partial, { force: true });
        throw cause;
      }
      return { id, size: size() };
    },

    size: async (id) => (await stat(path(id))).size,

    /**
     * `range` (bytes, inclusive end) delivers only a slice — that is what lets the
     * player seek.
     */
    async open(id, { start, end } = {}) {
      const { size } = await stat(path(id));
      return { stream: createReadStream(path(id), { start, end }), size };
    },

    delete: (id) => rm(path(id), { force: true }),

    /**
     * Everything that takes up space here — including a `.parcial` file from an
     * interrupted upload, which only exists as a leftover. Used by orphan cleanup.
     */
    async *list() {
      yield* await readdir(root);
    },
  };
}
