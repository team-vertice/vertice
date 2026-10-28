// Contrato do armazenamento de arquivos: o mesmo conjunto de testes vale para
// o disco e para o MinIO. O resto do chat só conhece estas três funções, então
// passar aqui é o que garante que trocar de um para o outro não quebra nada.
import { strict as assert } from "node:assert";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import { after, describe, it } from "node:test";
import { ArquivoGrandeDemais, criarArmazenamentoEmDisco } from "./armazenamento.js";
import { criarArmazenamentoS3 } from "./armazenamento-s3.js";

const fluxo = (conteudo) => Readable.from([Buffer.from(conteudo)]);

function contrato(name, montar) {
  describe(name, () => {
    it("guarda, devolve e apaga", async () => {
      const { armazenamento } = await montar();
      const { id, tamanho } = await armazenamento.salvar(fluxo("conteúdo"), 1024);
      assert.equal(tamanho, Buffer.byteLength("conteúdo"));
      const aberto = await armazenamento.abrir(id);
      assert.equal(aberto.tamanho, tamanho);
      assert.equal(await text(aberto.fluxo), "conteúdo");
      await armazenamento.apagar(id);
      await assert.rejects(() => armazenamento.abrir(id));
    });

    it("acima do limite recusa e não deixa sobra", async () => {
      const { armazenamento, restantes } = await montar();
      const before = await restantes();
      await assert.rejects(
        () => armazenamento.salvar(fluxo("x".repeat(2000)), 1000),
        ArquivoGrandeDemais,
      );
      assert.deepEqual(await restantes(), before);
    });

    it("devolve só um trecho, e diz o tamanho inteiro", async () => {
      const { armazenamento } = await montar();
      const { id } = await armazenamento.salvar(fluxo("0123456789"), 100);
      assert.equal(await armazenamento.tamanho(id), 10);
      assert.equal(await text((await armazenamento.abrir(id, { inicio: 2, fim: 5 })).fluxo), "2345");
      assert.equal(await text((await armazenamento.abrir(id, { inicio: 7 })).fluxo), "789");
      await armazenamento.apagar(id);
    });

    it("lista o que guarda", async () => {
      const { armazenamento } = await montar();
      const { id } = await armazenamento.salvar(fluxo("a"), 10);
      const ids = [];
      for await (const guardado of armazenamento.listar()) ids.push(guardado);
      assert.ok(ids.includes(id));
      await armazenamento.apagar(id);
    });

    it("apagar o que não existe não é erro", async () => {
      const { armazenamento } = await montar();
      await armazenamento.apagar("00000000-0000-4000-8000-000000000000");
    });
  });
}

const pastas = [];
contrato("armazenamento em disco", async () => {
  const pasta = await mkdtemp(join(tmpdir(), "vertice-arq-"));
  pastas.push(pasta);
  return {
    armazenamento: criarArmazenamentoEmDisco(pasta),
    restantes: async () => (await readdir(join(pasta, "arquivos")).catch(() => [])).sort(),
  };
});
after(() => Promise.all(pastas.map((p) => rm(p, { recursive: true, force: true }))));

// Com estas variáveis, o mesmo contrato roda contra um MinIO de verdade, num
// prefixo próprio do teste.
const S3 = process.env.VERTICE_TESTE_S3_ENDPOINT;
if (S3) {
  const prefixo = `teste-${Date.now()}/`;
  const opcoes = {
    endpoint: S3,
    bucket: process.env.VERTICE_TESTE_S3_BUCKET || "vertice",
    usuario: process.env.VERTICE_TESTE_S3_USUARIO,
    senha: process.env.VERTICE_TESTE_S3_SENHA,
    prefixo,
  };
  contrato("armazenamento no MinIO", async () => {
    const armazenamento = criarArmazenamentoS3(opcoes);
    const restantes = async () => {
      const ids = [];
      for await (const id of armazenamento.listar()) ids.push(id);
      return ids.sort();
    };
    return { armazenamento, restantes };
  });
}
