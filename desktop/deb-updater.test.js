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
    child.stdout = new EventEmitter();
    if (step.spawned) queueMicrotask(() => child.emit("spawn"));
    queueMicrotask(() => {
      if (step.stderr) child.stderr.emit("data", step.stderr);
      if (step.stdout) child.stdout.emit("data", step.stdout);
      child.emit("exit", step.code ?? 0);
    });
    return child;
  };
  impl.calls = () => calls;
  return impl;
}

/**
 * Terminal fallback: the silent sudo/pkexec/askpass attempts fail, a terminal
 * opens, and dpkg-query then reports the new version.
 */
function spawnTerminal({ installed = "2.5.2" } = {}) {
  const calls = [];
  const impl = (command, args, options) => {
    calls.push({ command, args, options });
    const child = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdout = new EventEmitter();
    queueMicrotask(() => {
      if (command === "dpkg-query") {
        child.stdout.emit("data", installed);
        child.emit("exit", 0);
        return;
      }
      if (command === "sudo" && args[0] === "-n") {
        child.stderr.emit("data", "sudo: a password is required");
        child.emit("exit", 1);
        return;
      }
      if (command === "pkexec") {
        child.stderr.emit("data", "pkexec must be setuid root");
        child.emit("exit", 127);
        return;
      }
      if (command === "sudo" && args[0] === "-A") {
        child.stderr.emit("data", "sudo: a password is required");
        child.emit("exit", 1);
        return;
      }
      child.emit("spawn");
      child.emit("exit", 0);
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
  spawn: customSpawn = null,
  openTerminal = false,
} = {}) {
  const application = app(appVersion);
  const fetchFeed = fakeFetch(text);
  const run = customSpawn
    ? customSpawn
    : results
      ? spawnSequence(results)
      : fakeSpawn(code, stderr);
  const updater = createDebUpdater({
    app: application,
    fetch: fetchFeed,
    spawn: run,
    tempDir: folder,
    initialWait: 60_000,
    interval: 60_000,
    openTerminal,
  });
  updater.start();
  active.push(updater);
  return { application, fetchFeed, run, updater };
}

describe(".deb updater", () => {
  it("installs silently with sudo -n and restarts the app", async () => {
    const { application, fetchFeed, run, updater } = setup({
      results: [{ code: 0 }],
    });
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
    const calls = run.calls();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].command, "sudo");
    assert.deepEqual(calls[0].args.slice(0, 4), [
      "-n",
      "apt-get",
      "install",
      "-y",
    ]);
    const packageFile = calls[0].args[4];
    assert.ok(packageFile.startsWith(folder));
    assert.deepEqual(await readFile(packageFile), BYTES);
    assert.equal(application.relaunched, 1);
    assert.equal(application.exited, 0);
    updater.stop();
  });

  it("asks with pkexec only when the silent install fails", async () => {
    const { application, run, updater } = setup({
      results: [
        { code: 1, stderr: "sudo: a password is required" },
        { code: 0 },
      ],
    });
    await updater.check();
    const result = await updater.install();

    assert.deepEqual(result, { ok: true });
    const calls = run.calls();
    assert.equal(calls.length, 2);
    assert.equal(calls[0].command, "sudo");
    assert.equal(calls[0].args[0], "-n");
    assert.equal(calls[1].command, "pkexec");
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
        { code: 1, stderr: "sudo: a password is required" },
        { code: 127, stderr: "pkexec must be setuid root" },
        { code: 0 },
      ],
    });
    await updater.check();
    const result = await updater.install();

    assert.deepEqual(result, { ok: true });
    const chamadas = run.calls();
    assert.equal(chamadas.length, 3);
    assert.equal(chamadas[0].command, "sudo");
    assert.equal(chamadas[1].command, "pkexec");
    assert.equal(chamadas[2].command, "sudo");
    assert.deepEqual(chamadas[2].args.slice(0, 4), [
      "-A",
      "apt-get",
      "install",
      "-y",
    ]);
    assert.ok(chamadas[2].options.env.SUDO_ASKPASS);
    assert.equal(chamadas[2].options.env.SUDO_ASKPASS_REQUIRE, "force");
    assert.equal(application.relaunched, 1);
    assert.equal(application.exited, 0);
    updater.stop();
  });

  it("opens a terminal when no graphical password prompt works", async () => {
    const { application, run, updater } = setup({
      spawn: spawnTerminal(),
      openTerminal: true,
    });
    await updater.check();
    const result = await updater.install();

    assert.deepEqual(result, { ok: true });
    const chamadas = run.calls();
    const terminal = chamadas.find(
      (call) => call.command === "x-terminal-emulator",
    );
    assert.ok(terminal, "expected a terminal to be opened");
    assert.deepEqual(terminal.args.slice(0, 4), [
      "-e",
      "sudo",
      "apt-get",
      "install",
    ]);
    const query = chamadas.find((call) => call.command === "dpkg-query");
    assert.ok(query, "expected dpkg-query before restarting");
    assert.equal(application.relaunched, 1);
    assert.equal(application.exited, 0);
    updater.stop();
  });

  it("explains the setuid problem when the sudo fallback also fails", async () => {
    const { application, updater } = setup({
      results: [
        { code: 1, stderr: "sudo: a password is required" },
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
      results: [
        { code: 1, stderr: "sudo: a password is required" },
        { code: 126, stderr: "not authorized" },
      ],
    });
    await updater.check();
    const result = await updater.install();
    assert.equal(result.error, "Authorization cancelled.");
    assert.equal(application.relaunched, 0);
    assert.equal(application.exited, null);
    updater.stop();
  });
});
