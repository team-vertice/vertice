import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { atalhoGlobalValido } from "./shortcuts.js";

describe("atalhos globais do Electron", () => {
  it("aceita qualquer número de modificadores, inclusive Ctrl+Shift+S", () => {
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

  it("recusa só combinação incompleta, duplicada ou tecla desconhecida", () => {
    for (const shortcut of ["", "Ctrl+", "Ctrl+Ctrl+S", "Ctrl+Shift+Desconhecida"])
      assert.equal(atalhoGlobalValido(shortcut), false, shortcut);
  });
});

import { EventEmitter } from "node:events";
import { atalhoDoTeclado, criarEscutaPassiva } from "./shortcuts.js";

// libuiohook codes (the same as UiohookKey).
const COD = { M: 50, S: 31, F8: 66, Space: 57, Ctrl: 29, Shift: 42, Num5: 76, VolumeUp: 0xe030, Backslash: 43 };
const evento = (keycode, mods = {}) => ({ keycode, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods });

describe("tecla da escuta passiva para o texto do atalho", () => {
  it("monta tecla sozinha e combinações, no formato do renderer", () => {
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

  it("modificador sozinho e tecla desconhecida não são atalho", () => {
    assert.equal(atalhoDoTeclado(evento(COD.Ctrl, { ctrlKey: true })), null);
    assert.equal(atalhoDoTeclado(evento(COD.Shift, { shiftKey: true })), null);
    assert.equal(atalhoDoTeclado(evento(9999)), null);
  });
});

describe("escuta passiva", () => {
  const montar = () => {
    const teclado = new EventEmitter();
    const acionadas = [];
    const escuta = criarEscutaPassiva({ teclado, aoAcionar: (acao) => acionadas.push(acao) });
    return { teclado, acionadas, escuta };
  };

  it("aciona só o que está vinculado", () => {
    const { teclado, acionadas, escuta } = montar();
    escuta.definir({ microfone: "M", som: "Ctrl+Shift+S", audio: null });
    teclado.emit("keydown", evento(COD.M));
    teclado.emit("keyup", evento(COD.M));
    teclado.emit("keydown", evento(COD.S, { ctrlKey: true, shiftKey: true }));
    teclado.emit("keyup", evento(COD.S));
    teclado.emit("keydown", evento(COD.S, { ctrlKey: true }));
    assert.deepEqual(acionadas, ["microfone", "som"]);
  });

  it("tecla segurada (repetição do sistema) aciona uma vez", () => {
    const { teclado, acionadas, escuta } = montar();
    escuta.definir({ microfone: "M", som: null, audio: null });
    for (let i = 0; i < 5; i++) teclado.emit("keydown", evento(COD.M));
    teclado.emit("keyup", evento(COD.M));
    teclado.emit("keydown", evento(COD.M));
    assert.deepEqual(acionadas, ["microfone", "microfone"]);
  });

  it("trocar ou remover os vínculos para de acionar o antigo", () => {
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

  it("vínculo inválido é recusado e os válidos continuam", () => {
    const { escuta } = montar();
    assert.deepEqual(escuta.definir({ microfone: "Ctrl+", som: "M", audio: null }).recusados, {
      microfone: "combinação inválida",
    });
  });
});
