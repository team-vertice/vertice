// Arquivos do chat num MinIO (ou qualquer S3). Mesma interface do disco —
// salvar, abrir, apagar —, então o resto do chat não sabe qual dos dois está
// em uso. Escolhido por ambiente, como o banco.
import { randomUUID } from "node:crypto";
import { Transform } from "node:stream";
import { ArquivoGrandeDemais } from "./armazenamento.js";

/**
 * @param {object} opcoes
 * @param {string} opcoes.endpoint  URL da API S3, ex.: http://192.168.31.2:9020
 * @param {string} opcoes.bucket
 * @param {string} opcoes.usuario   access key
 * @param {string} opcoes.senha     secret key
 * @param {string} [opcoes.prefixo] pasta dentro do bucket. Um por banco: a faxina
 *                                  de órfãos apaga do prefixo o que o banco não conhece,
 *                                  então dois servidores no mesmo prefixo se apagariam.
 */
export function criarArmazenamentoS3({ endpoint, bucket, usuario, senha, prefixo = "chat/" }) {
  const name = (id) => `${prefixo}${id}`;
  let pronto = null;

  // O cliente só carrega quando usado: o app desktop guarda em disco e nunca
  // precisa desta biblioteca.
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
        // O menor pedaço que o S3 aceita: cada envio segura só isto na
        // memória. O padrão (64 MB, e muito mais sem tamanho conhecido) fazia
        // um arquivo de 100 MB passar de 200 MB de pico no servidor.
        partSize: 5 * 1024 * 1024,
      });
      if (!(await connection.bucketExists(bucket))) await connection.makeBucket(bucket);
      return connection;
    })();
    // Uma falha (rede, senha) não pode ficar presa: a próxima tentativa recomeça.
    pronto.catch(() => (pronto = null));
    return pronto;
  }

  return {
    /** `tamanhoDeclarado` (o Content-Length) deixa o envio ir em pedaços pequenos. */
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
      // O erro do limite nasce no meio do fluxo; a corrida garante que ele
      // chega a quem chamou mesmo que o cliente S3 não o repasse.
      const estourou = new Promise((_, recusar) => counter.once("error", recusar));
      fluxo.once("error", (error) => counter.destroy(error));
      try {
        const tamanhoParaOS3 = Number.isFinite(tamanhoDeclarado) ? tamanhoDeclarado : undefined;
        await Promise.race([
          s3.putObject(bucket, name(id), fluxo.pipe(counter), tamanhoParaOS3),
          estourou,
        ]);
      } catch (erro) {
        // Nada de meio arquivo no bucket: nem o objeto, nem partes soltas.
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

    /** `faixa` (bytes, fim incluído) entrega só um trecho — é o que deixa pular no player. */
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

    /** Os ids guardados no prefixo, para a faxina de órfãos. */
    async *listar() {
      const s3 = await cliente();
      for await (const objeto of s3.listObjectsV2(bucket, prefixo, true))
        yield objeto.name.slice(prefixo.length);
    },
  };
}
