import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { desenharIcone } from "./icone.js";

const pixel = (bitmap, tamanho, x, y) => {
  const i = (y * tamanho + x) * 4;
  return { b: bitmap[i], g: bitmap[i + 1], r: bitmap[i + 2], a: bitmap[i + 3] };
};

describe("ícone do app", () => {
  it("sem fundo: o símbolo em verde-limão, o resto transparente (bandeja)", () => {
    const t = 64;
    const bitmap = desenharIcone(t);
    assert.equal(bitmap.length, t * t * 4);
    assert.equal(pixel(bitmap, t, 0, 0).a, 0);
    const centro = pixel(bitmap, t, 32, 32);
    assert.deepEqual([centro.r, centro.g, centro.b, centro.a], [0xc7, 0xf2, 0x77, 255]);
    assert.ok(pixel(bitmap, t, 2, 32).a > 200, "anel na borda");
    assert.equal(pixel(bitmap, t, 12, 32).a, 0, "miolo vazio");
  });

  it("com fundo: quadrado escuro de cantos arredondados, símbolo no meio (pacotes e janela)", () => {
    const t = 256;
    const bitmap = desenharIcone(t, { fundo: true });
    assert.equal(pixel(bitmap, t, 0, 0).a, 0, "canto arredondado fica transparente");
    const fundo = pixel(bitmap, t, 30, 128);
    assert.deepEqual([fundo.r, fundo.g, fundo.b, fundo.a], [0x10, 0x13, 0x12, 255], "fundo do app");
    const centro = pixel(bitmap, t, 128, 128);
    assert.deepEqual([centro.r, centro.g, centro.b, centro.a], [0xc7, 0xf2, 0x77, 255], "barra do meio");
  });
});
