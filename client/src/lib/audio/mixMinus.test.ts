// O worklet do mix-minus rodando de verdade, alimentado com sinais sintéticos
// que imitam o loopback do Windows: o que o app toca volta na captura como
// cópia digital, atrasada e com outro volume, somada ao som dos outros
// programas.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { estimarCaminhoDoEco } from "./estimadorDoEco";

interface Relatorio {
  confiavel: boolean;
  ganho: number;
  atraso_ms: number;
  reducao_dB: number;
}

type Mensagem =
  | ({ tipo: "relatorio" } & Relatorio)
  | { tipo: "amostras"; capturado: Float32Array; referencia: Float32Array };

type Processador = {
  process(entradas: Float32Array[][], saidas: Float32Array[][]): boolean;
  port: {
    postMessage(dado: Mensagem, transferir?: unknown[]): void;
    onmessage: ((evento: { data: unknown }) => void) | null;
  };
};

const TAXA = 48000;
const QUADRO = 128;
let MixMinus: new () => Processador;

beforeAll(async () => {
  vi.stubGlobal("sampleRate", TAXA);
  vi.stubGlobal(
    "AudioWorkletProcessor",
    class {
      port = { postMessage: (_: Mensagem) => {}, onmessage: null };
    },
  );
  vi.stubGlobal("registerProcessor", (_: string, classe: typeof MixMinus) => {
    MixMinus = classe;
  });
  // @ts-expect-error -- módulo de worklet em JS puro, sem tipos
  await import("../../../public/mix-minus.js");
});

/** Gerador determinístico, para o teste não depender da sorte. */
function ruido(semente: number) {
  let estado = semente;
  return () => {
    estado = (estado * 1664525 + 1013904223) >>> 0;
    return estado / 2 ** 31 - 1;
  };
}

/**
 * Roda o cancelador por `segundos`. A "voz" (referência) fala em frases de
 * 1,2 s com pausas de 0,8 s — fala de verdade tem pausa, e era nela que o
 * cancelador esquecia o eco. A música de fundo é um tom contínuo.
 */
function simular(
  segundos: number,
  {
    atraso_ms = 58.7,
    ganho = 0.343,
    tomReferencia = false,
  }: { atraso_ms?: number; ganho?: number; tomReferencia?: boolean } = {},
) {
  const mix = new MixMinus();
  const relatorios: Relatorio[] = [];
  // O mesmo vaivém que protecao.ts faz no app: amostra para o estimador, e o
  // caminho do eco de volta para o worklet.
  mix.port.postMessage = (dado) => {
    if (dado.tipo === "relatorio") relatorios.push(dado);
    else
      mix.port.onmessage?.({
        data: {
          tipo: "caminho",
          ...(estimarCaminhoDoEco(dado.capturado, dado.referencia, TAXA) ?? {
            atraso: 0,
            ganho: 0,
            confianca: 0,
          }),
        },
      });
  };

  const atrasoExato = (atraso_ms / 1000) * TAXA;
  const atraso = tomReferencia ? atrasoExato : Math.round(atrasoExato);
  const total = segundos * TAXA;
  const voz = new Float32Array(total + Math.ceil(atraso));
  const sorteio = ruido(7);
  for (let n = 0; n < total; n += 1)
    voz[n] = tomReferencia
      ? 0.2 * Math.sin((2 * Math.PI * 880 * n) / TAXA)
      : n % (2 * TAXA) < 1.2 * TAXA
        ? 0.2 * sorteio()
        : 0;

  // Energia do eco que entrou contra a do que sobrou na saída. A música é
  // conhecida, então o que sobra é exatamente saída menos música.
  let ecoAntes = 0;
  let ecoDepois = 0;
  let musicaAntes = 0;
  let musicaDepois = 0;

  for (let inicio = 0; inicio < total; inicio += QUADRO) {
    const capE = new Float32Array(QUADRO);
    const capD = new Float32Array(QUADRO);
    const refE = new Float32Array(QUADRO);
    const refD = new Float32Array(QUADRO);
    const musica = new Float32Array(QUADRO);
    for (let i = 0; i < QUADRO; i += 1) {
      const n = inicio + i;
      const tom = 0.3 * Math.sin((2 * Math.PI * 440 * n) / TAXA);
      musica[i] = tom;
      const indiceEco = n - atraso;
      const baseEco = Math.floor(indiceEco);
      const fracaoEco = indiceEco - baseEco;
      const eco =
        baseEco >= 0
          ? ganho *
            (voz[baseEco]! * (1 - fracaoEco) +
              voz[baseEco + 1]! * fracaoEco)
          : 0;
      capE[i] = capD[i] = tom + eco;
      refE[i] = refD[i] = voz[n]!;
    }
    const saidaE = new Float32Array(QUADRO);
    const saidaD = new Float32Array(QUADRO);
    mix.process([[capE, capD, refE, refD]], [[saidaE, saidaD]]);

    // Mede só a segunda metade: a primeira é o tempo de aprender.
    if (inicio < total / 2) continue;
    for (let i = 0; i < QUADRO; i += 1) {
      const tom = musica[i]!;
      const eco = capE[i]! - tom;
      ecoAntes += eco * eco;
      ecoDepois += (saidaE[i]! - tom) ** 2;
      musicaAntes += tom * tom;
      musicaDepois += saidaE[i]! * tom;
    }
  }
  return {
    relatorios,
    supressao_dB: 10 * Math.log10(ecoAntes / (ecoDepois || 1e-30)),
    // Projeção da saída na música: 1 = passou inteira.
    musica: musicaDepois / musicaAntes,
  };
}

describe("mix-minus", () => {
  it("tira a voz da chamada da captura, mesmo com pausas na fala", () => {
    const { supressao_dB } = simular(16);
    expect(supressao_dB).toBeGreaterThan(30);
  });

  it("continua confiável nas pausas, e reporta a redução do eco", () => {
    const { relatorios } = simular(16);
    const finais = relatorios.slice(-6);
    expect(finais.every((r) => r.confiavel)).toBe(true);
    // A régua que dispensa o portão: com a música alta na mistura, medir a
    // energia total dava ~0 dB mesmo cancelando.
    expect(Math.min(...finais.map((r) => r.reducao_dB))).toBeGreaterThanOrEqual(10);
    for (const r of finais) expect(r.atraso_ms).toBeCloseTo(58.7, 0);
  });

  it("cancela loopback com o atraso observado no Windows", () => {
    const { relatorios, supressao_dB } = simular(16, { atraso_ms: 147 });
    const finais = relatorios.slice(-6);
    expect(supressao_dB).toBeGreaterThan(30);
    expect(finais.every((r) => r.confiavel)).toBe(true);
    expect(Math.min(...finais.map((r) => r.reducao_dB))).toBeGreaterThanOrEqual(10);
    for (const r of finais) expect(r.atraso_ms).toBeCloseTo(147, 0);
  });

  it("cancela um tom contínuo da chamada sem amplificá-lo", () => {
    const resultado = simular(8, {
      atraso_ms: 0.7,
      ganho: 0.08,
      tomReferencia: true,
    });
    expect(resultado.supressao_dB).toBeGreaterThan(30);
  });

  it("não mexe no som dos outros programas", () => {
    const { musica } = simular(16);
    expect(musica).toBeCloseTo(1, 2);
  });
});
