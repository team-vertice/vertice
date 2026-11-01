import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { describe, it } from "node:test";
import { criarAtualizador, estadoIndisponivel } from "./updater.js";

function fakeUpdater() {
  const updater = new EventEmitter();
  updater.setFeedURL = (options) => {
    updater.feed = options;
  };
  updater.checkForUpdates = async () => ({});
  updater.quitAndInstall = (...args) => {
    updater.instalou = args;
  };
  return updater;
}

function montar(opcoes = {}) {
  const app = { getVersion: () => "2.3.0" };
  const autoUpdater = fakeUpdater();
  const estados = [];
  const atualizador = criarAtualizador({
    app,
    autoUpdater,
    estaEmpacotado: true,
    aoMudar: (estado) => estados.push(estado),
    ...opcoes,
  });
  return { app, autoUpdater, atualizador, estados };
}

describe("updater", () => {
  it("does not check in development", async () => {
    const { atualizador, autoUpdater } = montar({ estaEmpacotado: false });
    assert.equal(atualizador.status().estado, "indisponivel");
    assert.equal(atualizador.status().motivo, "desenvolvimento");
    assert.equal(await atualizador.verificar(), atualizador.status());
    assert.equal(autoUpdater.feed, undefined);
  });

  it("uses the configured server as the generic feed", () => {
    const { atualizador, autoUpdater } = montar();
    atualizador.iniciar("https://vertice.test/");
    assert.deepEqual(autoUpdater.feed, {
      provider: "generic",
      url: "https://vertice.test/updates",
    });
    atualizador.parar();
  });

  it("tracks download and becomes installable only when ready", async () => {
    const { atualizador, autoUpdater } = montar();
    atualizador.iniciar("https://vertice.test");

    autoUpdater.emit("checking-for-update");
    assert.equal(atualizador.status().estado, "verificando");

    autoUpdater.emit("update-available", { version: "2.4.0" });
    assert.equal(atualizador.status().versao, "2.4.0");

    autoUpdater.emit("download-progress", { percent: 41.7 });
    assert.equal(atualizador.status().percentual, 42);

    assert.deepEqual(atualizador.instalar(), {
      error: "Nenhuma atualização pronta para instalar.",
    });
    assert.equal(autoUpdater.instalou, undefined);

    autoUpdater.emit("update-downloaded", { version: "2.4.0" });
    assert.equal(atualizador.status().estado, "pronta");
    assert.deepEqual(atualizador.instalar(), { ok: true });
    // Like Discord/Steam: no NSIS wizard on restart.
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(autoUpdater.instalou, [true, true]);

    atualizador.parar();
  });

  it("maps a missing feed to unavailable instead of a scary error", () => {
    const { atualizador, autoUpdater } = montar();
    atualizador.iniciar("https://vertice.test");
    autoUpdater.emit("error", new Error("404 Not Found"));
    assert.equal(atualizador.status().estado, "indisponivel");
    assert.equal(atualizador.status().motivo, "sem-feed");
    atualizador.parar();
  });

  it("exports the reason used before the updater starts", () => {
    assert.deepEqual(estadoIndisponivel("falha", "2.3.0"), {
      estado: "indisponivel",
      motivo: "falha",
      versaoAtual: "2.3.0",
    });
  });
});
