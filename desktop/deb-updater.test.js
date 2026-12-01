// .deb updater: download, hash, and the pkexec call. No real apt/polkit runs.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import { createDebUpdater } from "./deb-updater.js";
import { OFFICIAL_UPDATE_URL } from "./update-source.js";

const BYTES = Buffer.from("fake deb package");
const SHA = createHash("sha512").update(BYTES).digest("base64");

let folder;
const active = [];

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "vertice-deb-"));
});

afterEach(async () => {
  for (const updater of active.splice(0)) updater.stop();
  await rm(folder, { recursive: true, force: true });
});

function app(version = "2.4.2") {
  return {
    version,
    relaunched: 0,
    exited: null,
    getVersion() {
      return this.version;
    },
    getPath() {
      return folder;
    },
    relaunch() {
      this.relaunched += 1;
    },
    exit(code) {
      this.exited = code;
    },
  };
}

function feed(version = "2.5.2", { deb = true } = {}) {
  return [
    `version: "${version}"`,
    "files:",
    '  - url: "Vertice-' + version + '-x86_64.AppImage"',
    '    sha512: "hash-do-appimage"',
    "    size: 10",
    ...(deb
      ? [
          '  - url: "Vertice-' + version + '-amd64.deb"',
          `    sha512: "${SHA}"`,
          `    size: ${BYTES.length}`,
        ]
      : []),
    'path: "Vertice-' + version + '-x86_64.AppImage"',
    "",
  ].join("\n");
}

function fakeFetch(text = feed()) {
  const calls = [];
  const impl = async (url) => {
    calls.push(String(url));
    if (/latest-linux(?:-arm64)?\.yml$/.test(String(url)))
      return new Response(text, { status: 200 });
    return new Response(BYTES, { status: 200 });
  };
  impl.calls = calls;
  return impl;
}

function fakeSpawn(code = 0, stderr = "") {
  let call = null;
  const impl = (command, args, options) => {
    call = { command, args, options };
    const child = new EventEmitter();
    child.stderr = new EventEmitter();
    queueMicrotask(() => {
      if (stderr) child.stderr.emit("data", stderr);
      child.emit("exit", code);
    });
    return child;
  };
  impl.call = () => call;
  return impl;
}

function spawnSequence(results) {
  const calls = [];
  const impl = (command, args, options) => {
    calls.push({ command, args, options });
    const step = results[Math.min(calls.length - 1, results.length - 1)];
    const child = new EventEmitter();
    child.stderr = new EventEmitter();
    queueMicrotask(() => {
      if (step.stderr) child.stderr.emit("data", step.stderr);
      child.emit("exit", step.code ?? 0);
    });
    return child;
  };
  impl.calls = () => calls;
  return impl;
}

function setup({
  appVersion = "2.4.2",
  text = feed(),
  code = 0,
  stderr = "",
  results = null,
} = {}) {
  const application = app(appVersion);
  const fetchFeed = fakeFetch(text);
  const run = results
    ? spawnSequence(results)
    : fakeSpawn(code, stderr);
  const updater = createDebUpdater({
    app: application,
    fetch: fetchFeed,
    spawn: run,
    tempDir: folder,
    initialWait: 60_000,
    interval: 60_000,
    openTerminal: false,
  });
  updater.start();
  active.push(updater);
  return { application, fetchFeed, run, updater };
}

describe(".deb updater", () => {
  it("downloads, verifies SHA-512 and installs with pkexec", async () => {
    const { application, fetchFeed, run, updater } = setup();
    const status = await updater.check();

    assert.equal(
      fetchFeed.calls[0],
      `${OFFICIAL_UPDATE_URL}/latest-linux.yml`,
    );
    assert.equal(status.estado, "pronta");
    assert.equal(status.versao, "2.5.2");
    assert.equal(status.percentual, 100);
    assert.equal(status.motivo, "deb");

    const result = await updater.install();
    assert.deepEqual(result, { ok: true });
    assert.equal(run.call().command, "pkexec");
    assert.deepEqual(run.call().args.slice(0, 3), [
      "apt-get",
      "install",
      "-y",
    ]);
    const packageFile = run.call().args[3];
    assert.ok(packageFile.startsWith(folder));
    assert.deepEqual(await readFile(packageFile), BYTES);
    assert.equal(application.relaunched, 1);
    assert.equal(application.exited, 0);
    updater.stop();
  });

  it("accepts electron-builder's unquoted YAML scalars", async () => {
    const text = feed("2.5.2")
      .replace(/^version: "([^"]+)"/m, "version: $1")
      .replace(/url: "([^"]+)"/g, "url: $1")
      .replace(/sha512: "([^"]+)"/g, "sha512: $1");
    const { updater } = setup({ text });
    const status = await updater.check();
    assert.equal(status.estado, "pronta");
    assert.equal(status.versao, "2.5.2");
    updater.stop();
  });

  it("says it is up to date when the feed is not newer", async () => {
    const { updater } = setup({
      appVersion: "2.5.2",
      text: feed("2.5.2"),
    });
    const status = await updater.check();
    assert.equal(status.estado, "atualizada");
    updater.stop();
  });

  it("does not accept a package with another hash", async () => {
    const text = feed().replace(SHA, "wrong-hash");
    const { updater } = setup({ text });
    const status = await updater.check();
    assert.equal(status.estado, "erro");
    assert.match(status.erro, /hash/i);
    updater.stop();
  });

  it("is unavailable when the server publishes no .deb", async () => {
    const { updater } = setup({ text: feed("2.5.2", { deb: false }) });
    const status = await updater.check();
    assert.equal(status.estado, "indisponivel");
    updater.stop();
  });

  it("falls back to sudo askpass when pkexec is not setuid root", async () => {
    const { application, run, updater } = setup({
      results: [
        { code: 127, stderr: "pkexec must be setuid root" },
        { code: 0 },
      ],
    });
    await updater.check();
    const result = await updater.install();

    assert.deepEqual(result, { ok: true });
    const chamadas = run.calls();
    assert.equal(chamadas.length, 2);
    assert.equal(chamadas[0].command, "pkexec");
    assert.equal(chamadas[1].command, "sudo");
    assert.deepEqual(chamadas[1].args.slice(0, 4), [
      "-A",
      "apt-get",
      "install",
      "-y",
    ]);
    assert.ok(chamadas[1].options.env.SUDO_ASKPASS);
    assert.equal(chamadas[1].options.env.SUDO_ASKPASS_REQUIRE, "force");
    assert.equal(application.relaunched, 1);
    assert.equal(application.exited, 0);
    updater.stop();
  });

  it("explains the setuid problem when the sudo fallback also fails", async () => {
    const { application, updater } = setup({
      results: [
        { code: 127, stderr: "pkexec must be setuid root" },
        { code: 1, stderr: "sudo: a password is required" },
      ],
    });
    await updater.check();
    const result = await updater.install();

    assert.match(result.error, /setuid root/i);
    assert.match(result.error, /apt-get install/);
    assert.equal(application.relaunched, 0);
    updater.stop();
  });

  it("reports cancelled authorization without closing the app", async () => {
    const { application, updater } = setup({
      code: 126,
      stderr: "not authorized",
    });
    await updater.check();
    const result = await updater.install();
    assert.equal(result.error, "Authorization cancelled.");
    assert.equal(application.relaunched, 0);
    assert.equal(application.exited, null);
    updater.stop();
  });
});
