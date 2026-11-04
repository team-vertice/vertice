// .deb updater: download, hash, and the pkexec call. No real apt/polkit runs.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import { criarAtualizadorDeb } from "./deb-updater.js";

const BYTES = Buffer.from("pacote deb falso");
const SHA = createHash("sha512").update(BYTES).digest("base64");

let folder;
const ativos = [];

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "vertice-deb-"));
});

afterEach(async () => {
  for (const atualizador of ativos.splice(0)) atualizador.parar();
  await rm(folder, { recursive: true, force: true });
});

function app(versao = "2.4.2") {
  return {
    versao,
    relancou: 0,
    saiu: null,
    getVersion() {
      return this.versao;
    },
    getPath() {
      return folder;
    },
    relaunch() {
      this.relancou += 1;
    },
    exit(codigo) {
      this.saiu = codigo;
    },
  };
}

function feed(versao = "2.5.2", { deb = true } = {}) {
  return [
    `version: "${versao}"`,
    "files:",
    '  - url: "/baixar/app-1/Vertice-' + versao + '-x86_64.AppImage"',
    '    sha512: "hash-do-appimage"',
    "    size: 10",
    ...(deb
      ? [
          '  - url: "/baixar/deb-1/Vertice-' + versao + '-amd64.deb"',
          `    sha512: "${SHA}"`,
          `    size: ${BYTES.length}`,
        ]
      : []),
    'path: "/baixar/app-1/Vertice-' + versao + '-x86_64.AppImage"',
    "",
  ].join("\n");
}

function fetchFake(texto = feed()) {
  const chamadas = [];
  const impl = async (url) => {
    chamadas.push(String(url));
    if (String(url).includes("/updates/latest-linux.yml"))
      return new Response(texto, { status: 200 });
    return new Response(BYTES, { status: 200 });
  };
  impl.chamadas = chamadas;
  return impl;
}

function spawnFake(codigo = 0, stderr = "") {
  let chamada = null;
  const impl = (comando, argumentos, opcoes) => {
    chamada = { comando, argumentos, opcoes };
    const filho = new EventEmitter();
    filho.stderr = new EventEmitter();
    queueMicrotask(() => {
      if (stderr) filho.stderr.emit("data", stderr);
      filho.emit("exit", codigo);
    });
    return filho;
  };
  impl.chamada = () => chamada;
  return impl;
}

function spawnSequencia(resultados) {
  const chamadas = [];
  const impl = (comando, argumentos, opcoes) => {
    chamadas.push({ comando, argumentos, opcoes });
    const passo = resultados[Math.min(chamadas.length - 1, resultados.length - 1)];
    const filho = new EventEmitter();
    filho.stderr = new EventEmitter();
    queueMicrotask(() => {
      if (passo.stderr) filho.stderr.emit("data", passo.stderr);
      filho.emit("exit", passo.codigo ?? 0);
    });
    return filho;
  };
  impl.chamadas = () => chamadas;
  return impl;
}

function montar({
  versaoApp = "2.4.2",
  texto = feed(),
  codigo = 0,
  stderr = "",
  resultados = null,
} = {}) {
  const aplicativo = app(versaoApp);
  const buscar = fetchFake(texto);
  const executar = resultados
    ? spawnSequencia(resultados)
    : spawnFake(codigo, stderr);
  const atualizador = criarAtualizadorDeb({
    app: aplicativo,
    fetch: buscar,
    spawn: executar,
    tempDir: folder,
    esperaInicial: 60_000,
    intervalo: 60_000,
  });
  atualizador.iniciar("https://vertice.test");
  ativos.push(atualizador);
  return { aplicativo, buscar, executar, atualizador };
}

describe("atualizador .deb", () => {
  it("downloads, verifies SHA-512 and installs with pkexec", async () => {
    const { aplicativo, executar, atualizador } = montar();
    const status = await atualizador.verificar();

    assert.equal(status.estado, "pronta");
    assert.equal(status.versao, "2.5.2");
    assert.equal(status.percentual, 100);
    assert.equal(status.motivo, "deb");

    const resultado = await atualizador.instalar();
    assert.deepEqual(resultado, { ok: true });
    assert.equal(executar.chamada().comando, "pkexec");
    assert.deepEqual(executar.chamada().argumentos.slice(0, 3), [
      "apt-get",
      "install",
      "-y",
    ]);
    const pacote = executar.chamada().argumentos[3];
    assert.ok(pacote.startsWith(folder));
    assert.deepEqual(await readFile(pacote), BYTES);
    assert.equal(aplicativo.relancou, 1);
    assert.equal(aplicativo.saiu, 0);
    atualizador.parar();
  });

  it("says it is up to date when the feed is not newer", async () => {
    const { atualizador } = montar({
      versaoApp: "2.5.2",
      texto: feed("2.5.2"),
    });
    const status = await atualizador.verificar();
    assert.equal(status.estado, "atualizada");
    atualizador.parar();
  });

  it("does not accept a package with another hash", async () => {
    const texto = feed().replace(SHA, "hash-errado");
    const { atualizador } = montar({ texto });
    const status = await atualizador.verificar();
    assert.equal(status.estado, "erro");
    assert.match(status.erro, /hash/i);
    atualizador.parar();
  });

  it("is unavailable when the server publishes no .deb", async () => {
    const { atualizador } = montar({ texto: feed("2.5.2", { deb: false }) });
    const status = await atualizador.verificar();
    assert.equal(status.estado, "indisponivel");
    atualizador.parar();
  });

  it("falls back to sudo askpass when pkexec is not setuid root", async () => {
    const { aplicativo, executar, atualizador } = montar({
      resultados: [
        { codigo: 127, stderr: "pkexec must be setuid root" },
        { codigo: 0 },
      ],
    });
    await atualizador.verificar();
    const resultado = await atualizador.instalar();

    assert.deepEqual(resultado, { ok: true });
    const chamadas = executar.chamadas();
    assert.equal(chamadas.length, 2);
    assert.equal(chamadas[0].comando, "pkexec");
    assert.equal(chamadas[1].comando, "sudo");
    assert.deepEqual(chamadas[1].argumentos.slice(0, 4), [
      "-A",
      "apt-get",
      "install",
      "-y",
    ]);
    assert.ok(chamadas[1].opcoes.env.SUDO_ASKPASS);
    assert.equal(chamadas[1].opcoes.env.SUDO_ASKPASS_REQUIRE, "force");
    assert.equal(aplicativo.relancou, 1);
    assert.equal(aplicativo.saiu, 0);
    atualizador.parar();
  });

  it("explains the setuid problem when the sudo fallback also fails", async () => {
    const { aplicativo, atualizador } = montar({
      resultados: [
        { codigo: 127, stderr: "pkexec must be setuid root" },
        { codigo: 1, stderr: "sudo: a password is required" },
      ],
    });
    await atualizador.verificar();
    const resultado = await atualizador.instalar();

    assert.match(resultado.error, /setuid root/i);
    assert.match(resultado.error, /apt-get install/);
    assert.equal(aplicativo.relancou, 0);
    atualizador.parar();
  });

  it("reports cancelled authorization without closing the app", async () => {
    const { aplicativo, atualizador } = montar({
      codigo: 126,
      stderr: "not authorized",
    });
    await atualizador.verificar();
    const resultado = await atualizador.instalar();
    assert.equal(resultado.error, "Autorização cancelada.");
    assert.equal(aplicativo.relancou, 0);
    assert.equal(aplicativo.saiu, null);
    atualizador.parar();
  });
});
