// Chat files on MinIO (or any S3). Same disk interface — save, open, delete — so
// the rest of the chat does not know which one is in use. Chosen by environment,
// like the database.
import { randomUUID } from "node:crypto";
import { Transform } from "node:stream";
import { ArquivoGrandeDemais } from "./storage.js";

/**
 * @param {object} opcoes
 * @param {string} opcoes.endpoint  S3 API URL, e.g.: http://192.168.31.2:9020
 * @param {string} opcoes.bucket
 * @param {string} opcoes.usuario   access key
 * @param {string} opcoes.senha     secret key
 * @param {string} [opcoes.prefixo] folder inside the bucket. One per database:
 *                                  orphan cleanup deletes anything the database does not
 *                                  know, so two servers sharing a prefix would delete
 *                                  each other's files.
 */
export function criarArmazenamentoS3({ endpoint, bucket, usuario, senha, prefixo = "chat/" }) {
  const name = (id) => `${prefixo}${id}`;
  let pronto = null;

  // The client only loads it when used: the desktop app stores files on disk and
  // never needs this library.
  function cliente() {
    pronto ??= (async () => {
      const Minio = await import("minio");
      const url = new URL(endpoint);
      const connection = new Minio.Client({
        endPoint: url.hostname,
        port: url.port ? Number(url.port) : undefined,
        useSSL: url.protocol === "https:",
        accessKey: usuario,
        secretKey: senha,
        // The smallest chunk S3 accepts: each upload holds only this much in memory.
        // The default (64 MB, and much more when the size is unknown) made a 100 MB
        // file peak above 200 MB on the server.
        partSize: 5 * 1024 * 1024,
      });
      if (!(await connection.bucketExists(bucket))) await connection.makeBucket(bucket);
      return connection;
    })();
    // A failure (network, password) must not get stuck: the next attempt starts over.
    pronto.catch(() => (pronto = null));
    return pronto;
  }

  return {
    /**
     * `tamanhoDeclarado` (the Content-Length) lets the upload go in small chunks.
     */
    async salvar(fluxo, limiteDeBytes, tamanhoDeclarado) {
      const s3 = await cliente();
      const id = randomUUID();
      let size = 0;
      const counter = new Transform({
        transform(pedaco, _codificacao, seguir) {
          size += pedaco.length;
          if (size > limiteDeBytes) seguir(new ArquivoGrandeDemais());
          else seguir(null, pedaco);
        },
      });
      // The limit error occurs mid-stream; the race ensures it reaches the caller
      // even if the S3 client does not forward it.
      const estourou = new Promise((_, recusar) => counter.once("error", recusar));
      fluxo.once("error", (error) => counter.destroy(error));
      try {
        const tamanhoParaOS3 = Number.isFinite(tamanhoDeclarado) ? tamanhoDeclarado : undefined;
        await Promise.race([
          s3.putObject(bucket, name(id), fluxo.pipe(counter), tamanhoParaOS3),
          estourou,
        ]);
      } catch (erro) {
        // No half-written file in the bucket: neither the object nor loose parts.
        await Promise.allSettled([
          s3.removeObject(bucket, name(id)),
          s3.removeIncompleteUpload(bucket, name(id)),
        ]);
        throw erro;
      }
      return { id, tamanho: size };
    },

    async tamanho(id) {
      const s3 = await cliente();
      return (await s3.statObject(bucket, name(id))).size;
    },

    /**
     * `faixa` (bytes, inclusive end) delivers only a slice — that is what lets the
     * player seek.
     */
    async abrir(id, { inicio, fim } = {}) {
      const s3 = await cliente();
      const { size } = await s3.statObject(bucket, name(id));
      if (inicio === undefined) return { fluxo: await s3.getObject(bucket, name(id)), tamanho: size };
      const until = fim ?? size - 1;
      return {
        fluxo: await s3.getPartialObject(bucket, name(id), inicio, until - inicio + 1),
        tamanho: size,
      };
    },

    async apagar(id) {
      const s3 = await cliente();
      await s3.removeObject(bucket, name(id));
    },

    /**
     * The ids stored in the prefix, for cleaning orphans.
     */
    async *listar() {
      const s3 = await cliente();
      for await (const objeto of s3.listObjectsV2(bucket, prefixo, true))
        yield objeto.name.slice(prefixo.length);
    },
  };
}
