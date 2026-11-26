import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isValidGlobalShortcut } from "./shortcuts.js";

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
      assert.equal(isValidGlobalShortcut(shortcut), true, shortcut);
  });

  it("rejects only incomplete, duplicate or unknown key combinations", () => {
    for (const shortcut of ["", "Ctrl+", "Ctrl+Ctrl+S", "Ctrl+Shift+Desconhecida"])
      assert.equal(isValidGlobalShortcut(shortcut), false, shortcut);
  });
});

import { EventEmitter } from "node:events";
import { shortcutFromKeyboardEvent, createPassiveListener } from "./shortcuts.js";

// libuiohook codes (the same as UiohookKey).
const COD = { M: 50, S: 31, F8: 66, Space: 57, Ctrl: 29, Shift: 42, Num5: 76, VolumeUp: 0xe030, Backslash: 43 };
const event = (keycode, mods = {}) => ({ keycode, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods });

describe("passive listening key to the shortcut text", () => {
  it("builds a lone key and combinations in the renderer format", () => {
    assert.equal(shortcutFromKeyboardEvent(event(COD.M)), "M");
    assert.equal(shortcutFromKeyboardEvent(event(COD.F8)), "F8");
    assert.equal(shortcutFromKeyboardEvent(event(COD.Space)), "Space");
    assert.equal(shortcutFromKeyboardEvent(event(COD.Num5)), "num5");
    assert.equal(shortcutFromKeyboardEvent(event(COD.VolumeUp)), "VolumeUp");
    assert.equal(shortcutFromKeyboardEvent(event(COD.Backslash, { ctrlKey: true })), "Ctrl+\\");
    assert.equal(shortcutFromKeyboardEvent(event(COD.S, { ctrlKey: true, shiftKey: true })), "Ctrl+Shift+S");
    assert.equal(
      shortcutFromKeyboardEvent(event(COD.S, { ctrlKey: true, altKey: true, shiftKey: true, metaKey: true })),
      "Ctrl+Alt+Shift+Super+S",
    );
  });

  it("a lone modifier and an unknown key are not a shortcut", () => {
    assert.equal(shortcutFromKeyboardEvent(event(COD.Ctrl, { ctrlKey: true })), null);
    assert.equal(shortcutFromKeyboardEvent(event(COD.Shift, { shiftKey: true })), null);
    assert.equal(shortcutFromKeyboardEvent(event(9999)), null);
  });
});

describe("passive listening", () => {
  const montar = () => {
    const teclado = new EventEmitter();
    const acionadas = [];
    const escuta = createPassiveListener({ keyboard: teclado, onTrigger: (action) => acionadas.push(action) });
    return { teclado, acionadas, escuta };
  };

  it("triggers only what is bound", () => {
    const { teclado, acionadas, escuta } = montar();
    escuta.apply({ microfone: "M", som: "Ctrl+Shift+S", audio: null });
    teclado.emit("keydown", event(COD.M));
    teclado.emit("keyup", event(COD.M));
    teclado.emit("keydown", event(COD.S, { ctrlKey: true, shiftKey: true }));
    teclado.emit("keyup", event(COD.S));
    teclado.emit("keydown", event(COD.S, { ctrlKey: true }));
    assert.deepEqual(acionadas, ["microfone", "som"]);
  });

  it("a held key (system repeat) triggers once", () => {
    const { teclado, acionadas, escuta } = montar();
    escuta.apply({ microfone: "M", som: null, audio: null });
    for (let i = 0; i < 5; i++) teclado.emit("keydown", event(COD.M));
    teclado.emit("keyup", event(COD.M));
    teclado.emit("keydown", event(COD.M));
    assert.deepEqual(acionadas, ["microfone", "microfone"]);
  });

  it("changing or removing bindings stops triggering the old one", () => {
    const { teclado, acionadas, escuta } = montar();
    escuta.apply({ microfone: "M", som: null, audio: null });
    escuta.apply({ microfone: "F8", som: null, audio: null });
    teclado.emit("keydown", event(COD.M));
    teclado.emit("keyup", event(COD.M));
    teclado.emit("keydown", event(COD.F8));
    teclado.emit("keyup", event(COD.F8));
    escuta.apply({ microfone: null, som: null, audio: null });
    teclado.emit("keydown", event(COD.F8));
    assert.deepEqual(acionadas, ["microfone"]);
  });

  it("an invalid binding is rejected and valid ones keep working", () => {
    const { escuta } = montar();
    assert.deepEqual(escuta.apply({ microfone: "Ctrl+", som: "M", audio: null }).recusados, {
      microfone: "invalid combination",
    });
  });
});
