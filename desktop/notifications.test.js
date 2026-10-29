import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAXIMO_NA_PILHA, posicaoDaPilha } from "./notifications.js";

const area = { x: 0, y: 0, largura: 1920, altura: 1080 };
const tamanho = { largura: 340, altura: 84 };

describe("pilha de notificações", () => {
  it("a primeira fica no canto inferior direito, com margem", () => {
    assert.deepEqual(posicaoDaPilha({ indice: 0, area, ...tamanho }), { x: 1920 - 340 - 16, y: 1080 - 84 - 16 });
  });

  it("as seguintes sobem, sem sobrepor", () => {
    const a = posicaoDaPilha({ indice: 0, area, ...tamanho });
    const b = posicaoDaPilha({ indice: 1, area, ...tamanho });
    assert.equal(a.x, b.x);
    assert.equal(a.y - b.y, 84 + 10);
  });

  it("respeita a área de trabalho que não começa em zero (segundo monitor)", () => {
    const deslocada = { x: 1920, y: 0, largura: 1920, altura: 1080 };
    assert.equal(posicaoDaPilha({ indice: 0, area: deslocada, ...tamanho }).x, 1920 + 1920 - 340 - 16);
  });

  it("há um limite de quantas aparecem ao mesmo tempo", () => {
    assert.equal(MAXIMO_NA_PILHA, 4);
  });
});
