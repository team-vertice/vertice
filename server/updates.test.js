import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, describe, it } from "node:test";
import {
  latestInstallerEntries,
  parseByteRange,
  serveCatalogUpdate,
  updateMetadataYaml,
} from "./updates.js";

const entries = [
  {
    id: "old",
    sistema: "linux",
    rotulo: "Linux (.deb)",
    versao: "2.3.0",
    nome: "Vertice-2.3.0-amd64.deb",
    tamanho: 10,
    sha512: "old",
    enviadoEm: 1,
  },
  {
    id: "deb",
    sistema: "linux",
    rotulo: "Linux (.deb)",
    versao: "2.4.0",
    nome: "Vertice-2.4.0-amd64.deb",
    tamanho: 20,
    sha512: "deb-hash",
    enviadoEm: 2,
  },
  {
    id: "app",
    sistema: "linux",
    rotulo: "Linux (AppImage)",
    versao: "2.4.0",
    nome: "Vertice-2.4.0-x86_64.AppImage",
    tamanho: 30,
    sha512: "app-hash",
    enviadoEm: 3,
  },
  {
    id: "win",
    sistema: "windows",
    rotulo: "Windows",
    versao: "9.0.0",
    nome: "Vertice-Setup-9.0.0.exe",
    tamanho: 40,
    sha512: "win-hash",
    enviadoEm: 4,
  },
  {
    id: "map",
    sistema: "windows",
    rotulo: "Windows (blockmap 9.0.0)",
    versao: "9.0.0",
    nome: "Vertice-Setup-9.0.0.exe.blockmap",
    tamanho: 5,
    sha512: "map-hash",
    enviadoEm: 5,
  },
];

describe("update feed", () => {
  let server;
  let base;

  before(async () => {
    const installers = {
      list: async () => entries,
      ensureSha512: async (entry) => entry,
    };
    server = createServer(async (request, response) => {
      const system = request.url.includes("latest-linux")
        ? "linux"
        : request.url.includes("latest.yml")
          ? "windows"
          : "macos";
      const served = await serveCatalogUpdate({
        installers,
        system,
        request,
        response,
      });
      if (!served) response.writeHead(404).end("Not found");
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    base = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it("builds latest-linux.yml from the newest admin installers", () => {
    const linux = latestInstallerEntries(entries, "linux");
    assert.deepEqual(linux.map((entry) => entry.id), ["app", "deb"]);
    const yaml = updateMetadataYaml(linux, "linux");
    assert.match(yaml, /version: "2\.4\.0"/);
    assert.match(yaml, /sha512: "app-hash"/);
    assert.match(yaml, /url: "\/baixar\/deb\/Vertice-2\.4\.0-amd64\.deb"/);
    assert.doesNotMatch(yaml, /2\.3\.0/);
    assert.match(
      yaml,
      /path: "\/baixar\/app\/Vertice-2\.4\.0-x86_64\.AppImage"/,
    );
  });

  it("serves the generated metadata without caching", async () => {
    const response = await fetch(`${base}/updates/latest-linux.yml`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.match(await response.text(), /2\.4\.0/);
  });

  it("attaches the uploaded blockmap to the Windows installer", () => {
    const windows = latestInstallerEntries(entries, "windows");
    assert.deepEqual(windows.map((entry) => entry.id), ["win"]);
    assert.equal(windows[0].blockmap?.id, "map");
    const yaml = updateMetadataYaml(windows, "windows");
    assert.match(yaml, /blockMapSize: 5/);
    // The file URL still points at the installer; electron-updater appends
    // ".blockmap" itself and the download route resolves it by name.
    assert.match(yaml, /url: "\/baixar\/win\/Vertice-Setup-9\.0\.0\.exe"/);
    assert.doesNotMatch(yaml, /url: ".*blockmap"/);
  });

  it("uses the Windows catalogue for latest.yml", async () => {
    const response = await fetch(`${base}/updates/latest.yml`);
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.match(body, /version: "9\.0\.0"/);
    assert.match(body, /Vertice-Setup-9\.0\.0\.exe/);
    assert.match(body, /blockMapSize: 5/);
  });

  it("returns 404 when the platform has no uploaded release", async () => {
    const response = await fetch(`${base}/updates/latest-mac.yml`);
    assert.equal(response.status, 404);
  });

  it("parses byte ranges used by the admin download route", () => {
    assert.deepEqual(parseByteRange("bytes=2-5", 10), { start: 2, end: 5 });
    assert.deepEqual(parseByteRange("bytes=5-", 10), { start: 5, end: 9 });
    assert.deepEqual(parseByteRange("bytes=-3", 10), { start: 7, end: 9 });
    assert.equal(parseByteRange("bytes=20-30", 10), null);
  });
});
