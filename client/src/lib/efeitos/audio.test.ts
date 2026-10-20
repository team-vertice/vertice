import { describe, expect, it } from "vitest";
import { moverFim, moverInicio, moverTrecho, picos, trechoInicial } from "./audio";

describe("trecho do efeito", () => {
  it("começa nos primeiros 10 s, ou no áudio todo se for mais curto", () => {
    expect(trechoInicial(30)).toEqual({ inicio: 0, fim: 10 });
    expect(trechoInicial(4)).toEqual({ inicio: 0, fim: 4 });
  });

  it("a alça da esquerda não deixa a janela passar de 10 s nem cruzar a direita", () => {
    expect(moverInicio(0, 25).inicio).toBe(15);
    expect(moverInicio(24.9, 25).inicio).toBeCloseTo(24.8);
    expect(moverInicio(-3, 8).inicio).toBe(0);
  });

  it("a alça da direita também respeita os 10 s e o fim do áudio", () => {
    expect(moverFim(40, 5, 30).fim).toBe(15);
    expect(moverFim(40, 25, 30).fim).toBe(30);
    expect(moverFim(5.05, 5, 30).fim).toBeCloseTo(5.2);
  });

  it("deslizar mantém o tamanho e fica dentro do áudio", () => {
    expect(moverTrecho({ inicio: 2, fim: 7 }, 100, 20)).toEqual({ inicio: 15, fim: 20 });
    expect(moverTrecho({ inicio: 2, fim: 7 }, -100, 20)).toEqual({ inicio: 0, fim: 5 });
  });
});

describe("forma de onda", () => {
  it("normaliza os picos pelo maior", () => {
    const dados = new Float32Array([0, 0.25, 0, -0.5]);
    const buffer = {
      length: 4,
      numberOfChannels: 1,
      getChannelData: () => dados,
    } as unknown as AudioBuffer;
    expect([...picos(buffer, 2)]).toEqual([0.5, 1]);
  });
});
