import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { criarBandeja } from "./bandeja.js";

describe("bandeja", () => {
  const montar = () => {
    const chamadas = [];
    let menu = null;
    let aoClicar = null;
    class Tray {
      constructor(imagem) { chamadas.push(["tray", imagem]); }
      setToolTip(texto) { chamadas.push(["dica", texto]); }
      setContextMenu(m) { menu = m; }
      on(evento, f) { if (evento === "click") aoClicar = f; }
    }
    const Menu = { buildFromTemplate: (itens) => itens };
    const nativeImage = { createFromBitmap: (bitmap, opcoes) => ({ bitmap, opcoes }) };
    const bandeja = criarBandeja({
      Tray, Menu, nativeImage,
      idioma: "pt",
      mostrar: () => chamadas.push(["mostrar"]),
      sair: () => chamadas.push(["sair"]),
    });
    return { bandeja, chamadas, menu: () => menu, clicar: () => aoClicar?.() };
  };

  it("menu com Abrir e Sair, cada um fazendo o seu", () => {
    const { chamadas, menu } = montar();
    assert.deepEqual(menu().map((item) => item.label), ["Abrir Vértice", "Sair"]);
    menu()[0].click();
    menu()[1].click();
    assert.deepEqual(chamadas.filter(([c]) => c === "mostrar" || c === "sair"), [["mostrar"], ["sair"]]);
  });

  it("clicar no ícone mostra a janela", () => {
    const { chamadas, clicar } = montar();
    clicar();
    assert.deepEqual(chamadas.at(-1), ["mostrar"]);
  });

  it("usa o ícone desenhado e a dica com o nome do app", () => {
    const { chamadas } = montar();
    const [, imagem] = chamadas.find(([c]) => c === "tray");
    assert.equal(imagem.opcoes.width, imagem.opcoes.height);
    assert.ok(chamadas.some(([c, t]) => c === "dica" && t === "Vértice"));
  });
});
