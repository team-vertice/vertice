import { describe, expect, it } from "vitest";
import { quemMostrarNoPalco, type CandidatoAoPalco } from "./palco";

const candidato = (extra: Partial<CandidatoAoPalco> = {}): CandidatoAoPalco => ({
  id: "ana",
  compartilhando: true,
  track: { readyState: "live", muted: false },
  ...extra,
});

describe("quem aparece no palco", () => {
  it("mostra quem está compartilhando com imagem", () => {
    expect(quemMostrarNoPalco([candidato()], [])).toEqual(["ana"]);
  });

  it("não mostra quem não anunciou compartilhamento", () => {
    expect(quemMostrarNoPalco([candidato({ compartilhando: false })], [])).toEqual([]);
  });

  it("não mostra quem ainda não tem track", () => {
    expect(quemMostrarNoPalco([candidato({ track: null })], [])).toEqual([]);
  });

  it("tira do palco quando a track termina", () => {
    const encerrada = candidato({ track: { readyState: "ended", muted: false } });
    expect(quemMostrarNoPalco([encerrada], ["ana"])).toEqual([]);
  });

  it("espera a primeira imagem antes de abrir o painel", () => {
    const muda = candidato({ track: { readyState: "live", muted: true } });
    expect(quemMostrarNoPalco([muda], [])).toEqual([]);
  });

  it("mantém o painel quando a tela para e a track fica muda", () => {
    // É este o caso do "piscar": tela parada pausa o codificador, a track fica
    // muda e o painel sumia. O último quadro tem que continuar na tela.
    const muda = candidato({ track: { readyState: "live", muted: true } });
    expect(quemMostrarNoPalco([muda], ["ana"])).toEqual(["ana"]);
  });

  it("uma tela parada não derruba o painel de outra pessoa", () => {
    const lista = [
      candidato({ id: "ana", track: { readyState: "live", muted: true } }),
      candidato({ id: "bia" }),
    ];
    expect(quemMostrarNoPalco(lista, ["ana"])).toEqual(["ana", "bia"]);
  });
});
