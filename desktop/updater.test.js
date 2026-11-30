import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { describe, it } from "node:test";
import { OFFICIAL_UPDATE_URL } from "./update-source.js";
import { createUpdater, unavailableState } from "./updater.js";

function fakeUpdater() {
  const updater = new EventEmitter();
  updater.setFeedURL = (options) => {
    updater.feed = options;
  };
  updater.checkForUpdates = async () => ({});
  updater.quitAndInstall = (...args) => {
    updater.installed = args;
  };
  return updater;
}

function setup(options = {}) {
  const app = { getVersion: () => "2.3.0" };
  const autoUpdater = fakeUpdater();
  const states = [];
  const updater = createUpdater({
    app,
    autoUpdater,
    isPackaged: true,
    onChange: (state) => states.push(state),
    ...options,
  });
  return { app, autoUpdater, updater, states };
}

describe("updater", () => {
  it("does not check in development", async () => {
    const { updater, autoUpdater } = setup({ isPackaged: false });
    assert.equal(updater.status().estado, "indisponivel");
    assert.equal(updater.status().motivo, "desenvolvimento");
    assert.equal(await updater.check(), updater.status());
    assert.equal(autoUpdater.feed, undefined);
  });

  it("always uses the official release feed, not the connected server", () => {
    const { updater, autoUpdater } = setup();
    // Extra arguments are ignored: old callers used to pass the server URL.
    updater.start("https://vertice.test/");
    assert.deepEqual(autoUpdater.feed, {
      provider: "generic",
      url: OFFICIAL_UPDATE_URL,
    });
    updater.stop();
  });

  it("tracks download and becomes installable only when ready", async () => {
    const { updater, autoUpdater } = setup();
    updater.start();

    autoUpdater.emit("checking-for-update");
    assert.equal(updater.status().estado, "verificando");

    autoUpdater.emit("update-available", { version: "2.4.0" });
    assert.equal(updater.status().versao, "2.4.0");

    autoUpdater.emit("download-progress", { percent: 41.7 });
    assert.equal(updater.status().percentual, 42);

    assert.deepEqual(updater.install(), {
      error: "No update ready to install.",
    });
    assert.equal(autoUpdater.installed, undefined);

    autoUpdater.emit("update-downloaded", { version: "2.4.0" });
    assert.equal(updater.status().estado, "pronta");
    assert.deepEqual(updater.install(), { ok: true });
    // Like Discord/Steam: no NSIS wizard on restart.
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(autoUpdater.installed, [true, true]);

    updater.stop();
  });

  it("maps a missing feed to unavailable instead of a scary error", () => {
    const { updater, autoUpdater } = setup();
    updater.start();
    autoUpdater.emit("error", new Error("404 Not Found"));
    assert.equal(updater.status().estado, "indisponivel");
    assert.equal(updater.status().motivo, "sem-feed");
    updater.stop();
  });

  it("exports the reason used before the updater starts", () => {
    assert.deepEqual(unavailableState("failure", "2.3.0"), {
      estado: "indisponivel",
      motivo: "failure",
      versaoAtual: "2.3.0",
    });
  });
});
