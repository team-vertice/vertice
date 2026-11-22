import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { after, describe, it } from "node:test";
import { createInstallers } from "./installers.js";

const folders = [];
const setup = (options = {}) => {
  const folder = mkdtempSync(join(tmpdir(), "installers-"));
  folders.push(folder);
  return { folder, installers: createInstallers({ folder, now: () => 5000, ...options }) };
};
after(() => folders.forEach((p) => rmSync(p, { recursive: true, force: true })));
const stream = (text) => Readable.from([Buffer.from(text)]);
const read = async (reading) => {
  const parts = [];
  for await (const p of reading) parts.push(p);
  return Buffer.concat(parts).toString();
};
const send = (i, text, extra = {}) =>
  i.save(stream(text), { sistema: "linux", rotulo: "Linux (.deb)", versao: "1.4.3", nome: "vertice.deb", ...extra });

describe("hosted installers", () => {
  it("saves the file and stores size, sha256 and sha512", async () => {
    const { installers } = setup();
    const e = await send(installers, "conteudo");
    assert.ok(e.sha512);
    assert.equal(e.tamanho, 8);
    assert.match(e.sha256, /^[a-f0-9]{64}$/);
    assert.equal(e.enviadoEm, 5000);
    const aberto = await installers.open(e.id);
    assert.equal(await read(aberto.fluxo), "conteudo");
    assert.equal(aberto.entrada.nome, "vertice.deb");
  });

  it("the same label replaces the previous one, and the old file disappears from disk", async () => {
    const { folder, installers } = setup();
    const oldItem = await send(installers, "velho", { versao: "1.0.0" });
    const newItem = await send(installers, "novo", { versao: "1.1.0" });
    assert.deepEqual((await installers.list()).map((e) => e.id), [newItem.id]);
    assert.equal(await installers.open(oldItem.id), null);
    assert.equal(readdirSync(join(folder, "arquivos")).length, 1);
  });

  it("deleting removes the entry and the file; deleting what does not exist returns false", async () => {
    const { folder, installers } = setup();
    const e = await send(installers, "x");
    assert.equal(await installers.delete(e.id), true);
    assert.equal(await installers.delete(e.id), false);
    assert.deepEqual(await installers.list(), []);
    assert.equal(readdirSync(join(folder, "arquivos")).length, 0);
  });

  it("the catalog survives reopening", async () => {
    const { folder, installers } = setup();
    const e = await send(installers, "x");
    const other = createInstallers({ folder });
    assert.deepEqual((await other.list()).map((i) => i.id), [e.id]);
  });

  it("stores sha512 and backfills old catalogue entries when asked", async () => {
    const { folder, installers } = setup();
    const saved = await send(installers, "conteudo");
    assert.ok(saved.sha512);

    const catalogFile = join(folder, "catalogo.json");
    const rows = JSON.parse(readFileSync(catalogFile, "utf8"));
    delete rows[0].sha512;
    writeFileSync(catalogFile, JSON.stringify(rows));

    const reopened = createInstallers({ folder });
    const [entry] = await reopened.list();
    assert.equal(entry.sha512, undefined);
    const filled = await reopened.ensureSha512(entry);
    assert.equal(filled.sha512, saved.sha512);
    assert.equal((await reopened.list())[0].sha512, saved.sha512);
  });

  it("public: links through the server's own download address and the highest version", async () => {
    const { installers } = setup();
    const deb = await send(installers, "a", { versao: "1.4.3" });
    await send(installers, "b", { sistema: "windows", rotulo: "Windows", nome: "Vertice Setup.exe", versao: "1.10.0" });
    const publico = await installers.publicList();
    assert.equal(publico.versao, "1.10.0", "compares number by number");
    assert.deepEqual(
      publico.links.map((l) => [l.sistema, l.rotulo]),
      [["windows", "Windows"], ["linux", "Linux (.deb)"]],
    );
    assert.equal(publico.links.find((l) => l.id === deb.id).url, `/baixar/${deb.id}/vertice.deb`);
    assert.equal(publico.links[0].url, `/baixar/${publico.links[0].id}/Vertice%20Setup.exe`);
  });

  it("accepts an Android APK and publishes it for the site and the updater", async () => {
    const { installers } = setup();
    const apk = await send(installers, "conteudo-apk", {
      sistema: "android",
      rotulo: "Android (APK)",
      nome: "vertice.apk",
      versao: "2.7.0",
    });
    assert.equal(apk.sistema, "android");
    assert.match(apk.sha512, /^[A-Za-z0-9+/]+=*$/);
    const publico = await installers.publicList();
    const link = publico.links.find((item) => item.sistema === "android");
    assert.equal(link.versao, "2.7.0");
    assert.equal(link.url, `/baixar/${apk.id}/vertice.apk`);
  });

  it("rejects invalid system, extension and version; nothing stays on disk", async () => {
    const { folder, installers } = setup();
    for (const bad of [{ sistema: "amiga" }, { nome: "vertice.sh" }, { versao: "um" }, { rotulo: "" }]) {
      await assert.rejects(() => send(installers, "x", bad), (error) => error.codigo === "invalido", JSON.stringify(bad));
    }
    assert.equal(readdirSync(join(folder, "arquivos")).length, 0);
  });

  it("over the limit: refuses and leaves no half-written file", async () => {
    const { folder, installers } = setup({ maxBytes: 10 });
    await assert.rejects(() => send(installers, "x".repeat(50)), (error) => error.codigo === "grande-demais");
    assert.equal(readdirSync(join(folder, "arquivos")).length, 0);
    assert.equal(existsSync(join(folder, "catalogo.json")), false);
  });

  it("the name the browser receives is just the name, without a path", async () => {
    const { installers } = setup();
    const e = await send(installers, "x", { nome: "C:\\pasta\\Vertice.exe", sistema: "windows", rotulo: "Windows" });
    assert.equal(e.nome, "Vertice.exe");
    // Going up a folder doesn't take you anywhere: the path is discarded.
    const travessia = await send(installers, "x", { nome: "../../etc/passwd.deb" });
    assert.equal(travessia.nome, "passwd.deb");
    assert.equal(existsSync(join(folders.at(-1), "arquivos", travessia.id)), true, "gravado dentro da pasta de arquivos");
  });

  it("with storage and catalog injected (MinIO + database), uses both — and no folder", async () => {
    const savedItems = new Map();
    let counter = 0;
    const storage = {
      save: async (stream, limit, declared) => {
        const body = await read(stream);
        const id = `id-externo-${++counter}`;
        savedItems.set(id, { body, limit, declared });
        return { id, tamanho: body.length };
      },
      open: async (id) => ({ fluxo: stream(savedItems.get(id).body), tamanho: savedItems.get(id).body.length }),
      delete: async (id) => savedItems.delete(id),
    };
    const rows = [];
    const catalog = {
      list: async () => [...rows],
      insert: async (e) => rows.push(e),
      remove: async (ids) => ids.forEach((id) => rows.splice(rows.findIndex((row) => row.id === id), 1)),
    };
    const installers = createInstallers({ storage, catalog, maxBytes: 99, now: () => 7 });
    const e = await installers.save(stream("abc"), { sistema: "linux", rotulo: "L", versao: "1.0.0", nome: "a.deb", tamanhoDeclarado: 3 });
    assert.equal(e.id, "id-externo-1");
    assert.equal(e.sha256, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    assert.deepEqual([savedItems.get("id-externo-1").limit, savedItems.get("id-externo-1").declared], [99, 3]);
    assert.deepEqual((await installers.list()).map((i) => i.id), ["id-externo-1"]);
    assert.equal(await read((await installers.open("id-externo-1")).fluxo), "abc");
    // The same label replaces: the old file leaves storage.
    const newItem = await installers.save(stream("xyz"), { sistema: "linux", rotulo: "L", versao: "1.1.0", nome: "a.deb" });
    assert.equal(newItem.id, "id-externo-2");
    assert.deepEqual(rows.map((l) => l.id), ["id-externo-2"]);
    assert.equal(savedItems.has("id-externo-1"), false, "o arquivo velho saiu do armazenamento");
    assert.equal(await installers.delete("id-externo-2"), true);
    assert.equal(rows.length, 0);
    assert.equal(savedItems.size, 0);
  });
});
