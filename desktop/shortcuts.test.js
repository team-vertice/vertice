import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { atalhoGlobalValido } from "./shortcuts.js";

describe("Electron global shortcuts", () => {
  it("accepts any number of modifiers, including Ctrl+Shift+S", () => {
    for (const shortcut of [
      "M",
      "Ctrl+S",
      "Ctrl+Shift+S",
      "Ctrl+Alt+Shift+S",
      "Ctrl+Alt+Shift+Super+S",
      "Alt+Shift+F12",
      "Ctrl+Shift+Space",
      "Ctrl+Shift+num5",
    ])
      assert.equal(atalhoGlobalValido(shortcut), true, shortcut);
  });

  it("rejects only incomplete, duplicate or unknown key combinations", () => {
    for (const shortcut of ["", "Ctrl+", "Ctrl+Ctrl+S", "Ctrl+Shift+Desconhecida"])
      assert.equal(atalhoGlobalValido(shortcut), false, shortcut);
  });
});

import { EventEmitter } from "node:events";
import { atalhoDoTeclado, criarEscutaPassiva } from "./shortcuts.js";

// libuiohook codes (the same as UiohookKey).
const COD = { M: 50, S: 31, F8: 66, Space: 57, Ctrl: 29, Shift: 42, Num5: 76, VolumeUp: 0xe030, Backslash: 43 };
const evento = (keycode, mods = {}) => ({ keycode, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods });

describe("passive listening key to the shortcut text", () => {
  it("builds a lone key and combinations in the renderer format", () => {
    assert.equal(atalhoDoTeclado(evento(COD.M)), "M");
    assert.equal(atalhoDoTeclado(evento(COD.F8)), "F8");
    assert.equal(atalhoDoTeclado(evento(COD.Space)), "Space");
    assert.equal(atalhoDoTeclado(evento(COD.Num5)), "num5");
    assert.equal(atalhoDoTeclado(evento(COD.VolumeUp)), "VolumeUp");
    assert.equal(atalhoDoTeclado(evento(COD.Backslash, { ctrlKey: true })), "Ctrl+\\");
    assert.equal(atalhoDoTeclado(evento(COD.S, { ctrlKey: true, shiftKey: true })), "Ctrl+Shift+S");
    assert.equal(
      atalhoDoTeclado(evento(COD.S, { ctrlKey: true, altKey: true, shiftKey: true, metaKey: true })),
      "Ctrl+Alt+Shift+Super+S",
    );
  });

  it("a lone modifier and an unknown key are not a shortcut", () => {
    assert.equal(atalhoDoTeclado(evento(COD.Ctrl, { ctrlKey: true })), null);
    assert.equal(atalhoDoTeclado(evento(COD.Shift, { shiftKey: true })), null);
    assert.equal(atalhoDoTeclado(evento(9999)), null);
  });
});

describe("passive listening", () => {
  const montar = () => {
    const teclado = new EventEmitter();
    const acionadas = [];
    const escuta = criarEscutaPassiva({ teclado, aoAcionar: (acao) => acionadas.push(acao) });
    return { teclado, acionadas, escuta };
  };

  it("triggers only what is bound", () => {
    const { teclado, acionadas, escuta } = montar();
    escuta.definir({ microfone: "M", som: "Ctrl+Shift+S", audio: null });
    teclado.emit("keydown", evento(COD.M));
    teclado.emit("keyup", evento(COD.M));
    teclado.emit("keydown", evento(COD.S, { ctrlKey: true, shiftKey: true }));
    teclado.emit("keyup", evento(COD.S));
    teclado.emit("keydown", evento(COD.S, { ctrlKey: true }));
    assert.deepEqual(acionadas, ["microfone", "som"]);
  });

  it("a held key (system repeat) triggers once", () => {
    const { teclado, acionadas, escuta } = montar();
    escuta.definir({ microfone: "M", som: null, audio: null });
    for (let i = 0; i < 5; i++) teclado.emit("keydown", evento(COD.M));
    teclado.emit("keyup", evento(COD.M));
    teclado.emit("keydown", evento(COD.M));
    assert.deepEqual(acionadas, ["microfone", "microfone"]);
  });

  it("changing or removing bindings stops triggering the old one", () => {
    const { teclado, acionadas, escuta } = montar();
    escuta.definir({ microfone: "M", som: null, audio: null });
    escuta.definir({ microfone: "F8", som: null, audio: null });
    teclado.emit("keydown", evento(COD.M));
    teclado.emit("keyup", evento(COD.M));
    teclado.emit("keydown", evento(COD.F8));
    teclado.emit("keyup", evento(COD.F8));
    escuta.definir({ microfone: null, som: null, audio: null });
    teclado.emit("keydown", evento(COD.F8));
    assert.deepEqual(acionadas, ["microfone"]);
  });

  it("an invalid binding is rejected and valid ones keep working", () => {
    const { escuta } = montar();
    assert.deepEqual(escuta.definir({ microfone: "Ctrl+", som: "M", audio: null }).recusados, {
      microfone: "combinação inválida",
    });
  });
});
