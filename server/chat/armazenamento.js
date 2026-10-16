// Arquivos do chat em disco. A interface (salvar, tamanho, abrir, apagar, listar) é tudo
// o que o resto do chat conhece: guardar em outro lugar é trocar este arquivo.
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

export class ArquivoGrandeDemais extends Error {}

export function criarArmazenamentoEmDisco(pasta) {
  const raiz = join(pasta, "arquivos");
  const pronta = mkdir(raiz, { recursive: true });
  // O id é sempre um UUID gerado aqui: nada vindo de fora vira caminho.
  const caminho = (id) => join(raiz, id);

  return {
    /**
     * Grava o fluxo em streaming, sem segurar o arquivo na memória. Passou do
     * limite, para no meio e não deixa sobra. Só depois de completo o arquivo
     * ganha o nome definitivo. O tamanho declarado (terceiro argumento da
     * interface) não serve aqui: o disco grava em streaming de qualquer jeito.
     */
    async salvar(fluxo, limiteDeBytes) {
      await pronta;
      const id = randomUUID();
      const parcial = `${caminho(id)}.parcial`;
      let tamanho = 0;
      const contador = new Transform({
        transform(pedaco, _codificacao, seguir) {
          tamanho += pedaco.length;
          if (tamanho > limiteDeBytes) seguir(new ArquivoGrandeDemais());
          else seguir(null, pedaco);
        },
      });
      try {
        await pipeline(fluxo, contador, createWriteStream(parcial));
        await rename(parcial, caminho(id));
      } catch (erro) {
        await rm(parcial, { force: true });
        throw erro;
      }
      return { id, tamanho };
    },

    tamanho: async (id) => (await stat(caminho(id))).size,

    /** `faixa` (bytes, fim incluído) entrega só um trecho — é o que deixa pular no player. */
    async abrir(id, { inicio, fim } = {}) {
      const { size } = await stat(caminho(id));
      return { fluxo: createReadStream(caminho(id), { start: inicio, end: fim }), tamanho: size };
    },

    apagar: (id) => rm(caminho(id), { force: true }),

    /**
     * Tudo o que ocupa espaço aqui — inclusive `.parcial` de um envio que caiu
     * no meio, que só existe como sobra. Serve para a faxina de órfãos.
     */
    async *listar() {
      await pronta;
      yield* await readdir(raiz);
    },
  };
}
