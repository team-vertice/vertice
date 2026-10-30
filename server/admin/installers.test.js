import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { after, describe, it } from "node:test";
import { criarInstaladores } from "./installers.js";

const pastas = [];
const montar = (opcoes = {}) => {
  const pasta = mkdtempSync(join(tmpdir(), "instaladores-"));
  pastas.push(pasta);
  return { pasta, instaladores: criarInstaladores({ pasta, agora: () => 5000, ...opcoes }) };
};
after(() => pastas.forEach((p) => rmSync(p, { recursive: true, force: true })));
const fluxo = (text) => Readable.from([Buffer.from(text)]);
const ler = async (leitura) => {
  const partes = [];
  for await (const p of leitura) partes.push(p);
  return Buffer.concat(partes).toString();
};
const enviar = (i, text, extra = {}) =>
  i.salvar(fluxo(text), { sistema: "linux", rotulo: "Linux (.deb)", versao: "1.4.3", nome: "vertice.deb", ...extra });

describe("hosted installers", () => {
  it("saves the file and stores what can be checked: size and sha256", async () => {
    const { instaladores } = montar();
    const e = await enviar(instaladores, "conteudo");
    assert.equal(e.tamanho, 8);
    assert.match(e.sha256, /^[a-f0-9]{64}$/);
    assert.equal(e.enviadoEm, 5000);
    const aberto = await instaladores.abrir(e.id);
    assert.equal(await ler(aberto.fluxo), "conteudo");
    assert.equal(aberto.entrada.nome, "vertice.deb");
  });

  it("the same label replaces the previous one, and the old file disappears from disk", async () => {
    const { pasta, instaladores } = montar();
    const velho = await enviar(instaladores, "velho", { versao: "1.0.0" });
    const newItem = await enviar(instaladores, "novo", { versao: "1.1.0" });
    assert.deepEqual((await instaladores.listar()).map((e) => e.id), [newItem.id]);
    assert.equal(await instaladores.abrir(velho.id), null);
    assert.equal(readdirSync(join(pasta, "arquivos")).length, 1);
  });

  it("deleting removes the entry and the file; deleting what does not exist returns false", async () => {
    const { pasta, instaladores } = montar();
    const e = await enviar(instaladores, "x");
    assert.equal(await instaladores.apagar(e.id), true);
    assert.equal(await instaladores.apagar(e.id), false);
    assert.deepEqual(await instaladores.listar(), []);
    assert.equal(readdirSync(join(pasta, "arquivos")).length, 0);
  });

  it("the catalog survives reopening", async () => {
    const { pasta, instaladores } = montar();
    const e = await enviar(instaladores, "x");
    const other = criarInstaladores({ pasta });
    assert.deepEqual((await other.listar()).map((i) => i.id), [e.id]);
  });

  it("public: links through the server's own download address and the highest version", async () => {
    const { instaladores } = montar();
    const deb = await enviar(instaladores, "a", { versao: "1.4.3" });
    await enviar(instaladores, "b", { sistema: "windows", rotulo: "Windows", nome: "Vertice Setup.exe", versao: "1.10.0" });
    const publico = await instaladores.publicos();
    assert.equal(publico.versao, "1.10.0", "compara número a número");
    assert.deepEqual(
      publico.links.map((l) => [l.sistema, l.rotulo]),
      [["windows", "Windows"], ["linux", "Linux (.deb)"]],
    );
    assert.equal(publico.links.find((l) => l.id === deb.id).url, `/baixar/${deb.id}/vertice.deb`);
    assert.equal(publico.links[0].url, `/baixar/${publico.links[0].id}/Vertice%20Setup.exe`);
  });

  it("rejects invalid system, extension and version; nothing stays on disk", async () => {
    const { pasta, instaladores } = montar();
    for (const ruim of [{ sistema: "amiga" }, { nome: "vertice.sh" }, { versao: "um" }, { rotulo: "" }]) {
      await assert.rejects(() => enviar(instaladores, "x", ruim), (error) => error.codigo === "invalido", JSON.stringify(ruim));
    }
    assert.equal(readdirSync(join(pasta, "arquivos")).length, 0);
  });

  it("over the limit: refuses and leaves no half-written file", async () => {
    const { pasta, instaladores } = montar({ maxBytes: 10 });
    await assert.rejects(() => enviar(instaladores, "x".repeat(50)), (error) => error.codigo === "grande-demais");
    assert.equal(readdirSync(join(pasta, "arquivos")).length, 0);
    assert.equal(existsSync(join(pasta, "catalogo.json")), false);
  });

  it("the name the browser receives is just the name, without a path", async () => {
    const { instaladores } = montar();
    const e = await enviar(instaladores, "x", { nome: "C:\\pasta\\Vertice.exe", sistema: "windows", rotulo: "Windows" });
    assert.equal(e.nome, "Vertice.exe");
    // Going up a folder doesn't take you anywhere: the path is discarded.
    const travessia = await enviar(instaladores, "x", { nome: "../../etc/passwd.deb" });
    assert.equal(travessia.nome, "passwd.deb");
    assert.equal(existsSync(join(pastas.at(-1), "arquivos", travessia.id)), true, "gravado dentro da pasta de arquivos");
  });

  it("with storage and catalog injected (MinIO + database), uses both — and no folder", async () => {
    const guardados = new Map();
    let counter = 0;
    const armazenamento = {
      salvar: async (fluxo, limite, declarado) => {
        const body = await ler(fluxo);
        const id = `id-externo-${++counter}`;
        guardados.set(id, { corpo: body, limite, declarado });
        return { id, tamanho: body.length };
      },
      abrir: async (id) => ({ fluxo: fluxo(guardados.get(id).corpo), tamanho: guardados.get(id).corpo.length }),
      apagar: async (id) => guardados.delete(id),
    };
    const linhas = [];
    const catalogo = {
      listar: async () => [...linhas],
      inserir: async (e) => linhas.push(e),
      remover: async (ids) => ids.forEach((id) => linhas.splice(linhas.findIndex((l) => l.id === id), 1)),
    };
    const instaladores = criarInstaladores({ armazenamento, catalogo, maxBytes: 99, agora: () => 7 });
    const e = await instaladores.salvar(fluxo("abc"), { sistema: "linux", rotulo: "L", versao: "1.0.0", nome: "a.deb", tamanhoDeclarado: 3 });
    assert.equal(e.id, "id-externo-1");
    assert.equal(e.sha256, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    assert.deepEqual([guardados.get("id-externo-1").limite, guardados.get("id-externo-1").declarado], [99, 3]);
    assert.deepEqual((await instaladores.listar()).map((i) => i.id), ["id-externo-1"]);
    assert.equal(await ler((await instaladores.abrir("id-externo-1")).fluxo), "abc");
    // The same label replaces: the old file leaves storage.
    const newItem = await instaladores.salvar(fluxo("xyz"), { sistema: "linux", rotulo: "L", versao: "1.1.0", nome: "a.deb" });
    assert.equal(newItem.id, "id-externo-2");
    assert.deepEqual(linhas.map((l) => l.id), ["id-externo-2"]);
    assert.equal(guardados.has("id-externo-1"), false, "o arquivo velho saiu do armazenamento");
    assert.equal(await instaladores.apagar("id-externo-2"), true);
    assert.equal(linhas.length, 0);
    assert.equal(guardados.size, 0);
  });
});
