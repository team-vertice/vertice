// Chat files on disk. The interface (save, size, open, delete, list) is everything
// the rest of the chat knows: storing them elsewhere means swapping this file.
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, mkdirSync } from "node:fs";
import { readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

export class ArquivoGrandeDemais extends Error {}

export function criarArmazenamentoEmDisco(pasta) {
  const raiz = join(pasta, "arquivos");
  mkdirSync(raiz, { recursive: true });
  // The id is always a UUID generated here: nothing coming from outside becomes a path.
  const caminho = (id) => join(raiz, id);

  return {
    /**
     * Writes the stream without holding the file in memory. If it exceeds the
     * limit, it stops midway and leaves no leftovers. Only when complete does the
     * file get its final name. The declared size (third argument of the interface)
     * is not used here: disk writes in streaming anyway.
     */
    async salvar(fluxo, limiteDeBytes) {
      const id = randomUUID();
      const parcial = `${caminho(id)}.parcial`;
      let size = 0;
      const counter = new Transform({
        transform(pedaco, _codificacao, seguir) {
          size += pedaco.length;
          if (size > limiteDeBytes) seguir(new ArquivoGrandeDemais());
          else seguir(null, pedaco);
        },
      });
      try {
        await pipeline(fluxo, counter, createWriteStream(parcial));
        await rename(parcial, caminho(id));
      } catch (erro) {
        await rm(parcial, { force: true });
        throw erro;
      }
      return { id, tamanho: size };
    },

    tamanho: async (id) => (await stat(caminho(id))).size,

    /**
     * `faixa` (bytes, inclusive end) delivers only a slice — that is what lets the
     * player seek.
     */
    async abrir(id, { inicio, fim } = {}) {
      const { size } = await stat(caminho(id));
      return { fluxo: createReadStream(caminho(id), { start: inicio, end: fim }), tamanho: size };
    },

    apagar: (id) => rm(caminho(id), { force: true }),

    /**
     * Everything that takes up space here — including a `.parcial` file from an
     * interrupted upload, which only exists as a leftover. Used by orphan cleanup.
     */
    async *listar() {
      yield* await readdir(raiz);
    },
  };
}
