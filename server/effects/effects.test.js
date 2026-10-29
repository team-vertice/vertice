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
import { criarEfeitos } from "./index.js";

function armazenamentoDeMemoria() {
  const objetos = new Map();
  return {
    objetos,
    async salvar(fluxo) {
      const id = randomUUID();
      const bytes = await buffer(fluxo);
      objetos.set(id, bytes);
      return { id, tamanho: bytes.length };
    },
    async abrir(id) {
      const bytes = objetos.get(id);
      if (!bytes) throw new Error("não existe");
      return { fluxo: Readable.from([bytes]), tamanho: bytes.length };
    },
    async apagar(id) {
      objetos.delete(id);
    },
  };
}

const pastas = [];
after(() => Promise.all(pastas.map((p) => rm(p, { recursive: true, force: true }))));

async function montar({ armazenamento, pasta } = {}) {
  const data = pasta ?? (await mkdtemp(join(tmpdir(), "vertice-efeitos-teste-")));
  if (!pasta) pastas.push(data);
  const sent = [];
  const socket = { id: "s1", name: "ana" };
  const rooms = {
    socketPorToken: (t) => (t === "tok" ? socket : null),
    enviar: (_s, m) => sent.push(m),
    salaDe: () => "SALA",
    membros: () => [socket],
  };
  const effects = await criarEfeitos({ salas: rooms, todos: () => [socket], dados: data, armazenamento });
  const http = createServer((p, r) => effects.aoHttp(p, r).then((tratou) => tratou || r.writeHead(404).end()));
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
    await effects.encerrar();
  };
  return { efeitos: effects, base, criar: create, enviadas: sent, fechar: close, dados: data };
}

describe("efeitos com MinIO", () => {
  it("o áudio vai para o armazenamento, não para o banco", async () => {
    const armazenamento = armazenamentoDeMemoria();
    const { criar, base, fechar, efeitos } = await montar({ armazenamento });
    const resposta = await criar(Buffer.from("conteudo-do-efeito"));
    assert.equal(resposta.status, 201);
    const { efeito } = await resposta.json();
    assert.equal(armazenamento.objetos.size, 1);
    assert.equal([...armazenamento.objetos.values()][0].toString(), "conteudo-do-efeito");

    const audio = await fetch(`${base}/efeitos/${efeito.id}`);
    assert.equal(audio.status, 200);
    assert.equal(audio.headers.get("content-type"), "audio/webm");
    assert.equal(Buffer.from(await audio.arrayBuffer()).toString(), "conteudo-do-efeito");
    assert.equal((await efeitos.listar()).length, 1);
    await fechar();
  });

  it("remover apaga o objeto também", async () => {
    const armazenamento = armazenamentoDeMemoria();
    const { criar, efeitos, fechar } = await montar({ armazenamento });
    const { efeito } = await (await criar()).json();
    const socket = { id: "s1", name: "ana" };
    await efeitos.aoMensagem(socket, { type: "efeito:remover", id: efeito.id });
    assert.equal(armazenamento.objetos.size, 0);
    assert.equal((await efeitos.listar()).length, 0);
    await fechar();
  });

  it("objeto sumido do armazenamento responde 404, sem derrubar o servidor", async () => {
    const armazenamento = armazenamentoDeMemoria();
    const { criar, base, fechar } = await montar({ armazenamento });
    const { efeito } = await (await criar()).json();
    armazenamento.objetos.clear();
    const audio = await fetch(`${base}/efeitos/${efeito.id}`);
    assert.equal(audio.status, 404);
    await fechar();
  });

  it("efeitos antigos (áudio no banco) migram para o armazenamento ao subir", async () => {
    const pasta = await mkdtemp(join(tmpdir(), "vertice-efeitos-migra-"));
    pastas.push(pasta);
    // Before: without storage, audio lives in the database.
    const before = await montar({ pasta });
    const { efeito } = await (await before.criar(Buffer.from("antigo"))).json();
    await before.fechar();

    // After: the same database, now with storage.
    const armazenamento = armazenamentoDeMemoria();
    const depois = await montar({ pasta, armazenamento });
    await depois.efeitos.migracaoDosAudios;
    assert.equal(armazenamento.objetos.size, 1);
    assert.equal([...armazenamento.objetos.values()][0].toString(), "antigo");
    const audio = await fetch(`${depois.base}/efeitos/${efeito.id}`);
    assert.equal(Buffer.from(await audio.arrayBuffer()).toString(), "antigo");
    // A second startup does not duplicate.
    await depois.efeitos.migracaoDosAudios;
    assert.equal(armazenamento.objetos.size, 1);
    await depois.fechar();
  });
});

describe("efeitos sem MinIO", () => {
  it("segue guardando o áudio no banco", async () => {
    const { criar, base, fechar } = await montar();
    const { efeito } = await (await criar(Buffer.from("no-banco"))).json();
    const audio = await fetch(`${base}/efeitos/${efeito.id}`);
    assert.equal(Buffer.from(await audio.arrayBuffer()).toString(), "no-banco");
    await fechar();
  });
});
