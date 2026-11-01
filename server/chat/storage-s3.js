// Chat files on MinIO (or any S3). Same disk interface — save, open, delete — so
// the rest of the chat does not know which one is in use. Chosen by environment,
// like the database.
import { randomUUID } from "node:crypto";
import { Transform } from "node:stream";
import { FileTooLarge } from "./storage.js";

/**
 * @param {object} options
 * @param {string} options.endpoint  S3 API URL, e.g.: http://192.168.31.2:9020
 * @param {string} options.bucket
 * @param {string} options.user   access key
 * @param {string} options.password     secret key
 * @param {string} [options.prefix] folder inside the bucket. One per database:
 *                                  orphan cleanup deletes anything the database does not
 *                                  know, so two servers sharing a prefix would delete
 *                                  each other's files.
 */
export function createS3Storage({ endpoint, bucket, user, password, prefix = "chat/" }) {
  const name = (id) => `${prefix}${id}`;
  let done = null;

  // The client only loads it when used: the desktop app stores files on disk and
  // never needs this library.
  function client() {
    done ??= (async () => {
      const Minio = await import("minio");
      const url = new URL(endpoint);
      const connection = new Minio.Client({
        endPoint: url.hostname,
        port: url.port ? Number(url.port) : undefined,
        useSSL: url.protocol === "https:",
        accessKey: user,
        secretKey: password,
        // The smallest chunk S3 accepts: each upload holds only this much in memory.
        // The default (64 MB, and much more when the size is unknown) made a 100 MB
        // file peak above 200 MB on the server.
        partSize: 5 * 1024 * 1024,
      });
      if (!(await connection.bucketExists(bucket))) await connection.makeBucket(bucket);
      return connection;
    })();
    // A failure (network, password) must not get stuck: the next attempt starts over.
    done.catch(() => (done = null));
    return done;
  }

  return {
    /**
     * `tamanhoDeclarado` (the Content-Length) lets the upload go in small chunks.
     */
    async save(stream, byteLimit, declaredSize) {
      const s3 = await client();
      const id = randomUUID();
      let size = 0;
      const counter = new Transform({
        transform(chunk, _encoding, next) {
          size += chunk.length;
          if (size > byteLimit) next(new FileTooLarge());
          else next(null, chunk);
        },
      });
      // The limit error occurs mid-stream; the race ensures it reaches the caller
      // even if the S3 client does not forward it.
      const overflowed = new Promise((_, reject) => counter.once("error", reject));
      stream.once("error", (error) => counter.destroy(error));
      try {
        const sizeForS3 = Number.isFinite(declaredSize) ? declaredSize : undefined;
        await Promise.race([
          s3.putObject(bucket, name(id), stream.pipe(counter), sizeForS3),
          overflowed,
        ]);
      } catch (cause) {
        // No half-written file in the bucket: neither the object nor loose parts.
        await Promise.allSettled([
          s3.removeObject(bucket, name(id)),
          s3.removeIncompleteUpload(bucket, name(id)),
        ]);
        throw cause;
      }
      return { id, tamanho: size };
    },

    async size(id) {
      const s3 = await client();
      return (await s3.statObject(bucket, name(id))).size;
    },

    /**
     * `faixa` (bytes, inclusive end) delivers only a slice — that is what lets the
     * player seek.
     */
    async open(id, { start, end } = {}) {
      const s3 = await client();
      const { size } = await s3.statObject(bucket, name(id));
      if (start === undefined) return { fluxo: await s3.getObject(bucket, name(id)), tamanho: size };
      const until = end ?? size - 1;
      return {
        fluxo: await s3.getPartialObject(bucket, name(id), start, until - start + 1),
        tamanho: size,
      };
    },

    async delete(id) {
      const s3 = await client();
      await s3.removeObject(bucket, name(id));
    },

    /**
     * The ids stored in the prefix, for cleaning orphans.
     */
    async *list() {
      const s3 = await client();
      for await (const object of s3.listObjectsV2(bucket, prefix, true))
        yield object.name.slice(prefix.length);
    },
  };
}
