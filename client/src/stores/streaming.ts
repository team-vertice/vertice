// Screen sharing: selector state, quality and display mode.
import { create } from "zustand";
import { ARMAZENAMENTO, PADROES } from "@/config";
import type {
  CaptureSource,
  ViewMode,
  Quality,
  AudioOutput,
} from "@/types/domain";

function lerQualidade(): Quality {
  try {
    const bruto = localStorage.getItem(ARMAZENAMENTO.qualidade);
    return bruto
      ? { ...PADROES.qualidade, ...JSON.parse(bruto) }
      : { ...PADROES.qualidade };
  } catch {
    return { ...PADROES.qualidade };
  }
}

function lerModo(): ViewMode {
  const bruto = localStorage.getItem(ARMAZENAMENTO.visualizacao);
  return bruto === "destaque" || bruto === "transmissao" ? bruto : "grade";
}

interface EstadoDaTransmissao {
  compartilhando: boolean;
  /**
 * Ids of whoever is currently streaming video.
 */
  transmissoes: string[];
  qualidade: Quality;
  modo: ViewMode;
  modoEscolhidoPeloUsuario: boolean;

  seletorAberto: boolean;
  fontes: CaptureSource[];
  tipoDeFonte: "screen" | "window";
  fonteEscolhida: string | null;
  saidas: AudioOutput[];
  audioDisponivel: boolean;
  audioExcluiProprio: boolean;
  modoDeAudio: string;
  comAudio: boolean;
  saidaEscolhida: string | null;

  definirCompartilhando: (ativo: boolean) => void;
  definirTransmissoes: (ids: string[]) => void;
  definirQualidade: (qualidade: Quality) => void;
  definirModo: (modo: ViewMode, doUsuario?: boolean) => void;
  abrirSeletor: (dados: {
    fontes: CaptureSource[];
    saidas: AudioOutput[];
    audioDisponivel: boolean;
    audioExcluiProprio: boolean;
    modoDeAudio: string;
  }) => void;
  fecharSeletor: () => void;
  escolherFonte: (id: string) => void;
  definirTipoDeFonte: (tipo: "screen" | "window") => void;
  definirComAudio: (ativo: boolean) => void;
  definirSaida: (id: string) => void;
}

export const useTransmissao = create<EstadoDaTransmissao>((set) => ({
  compartilhando: false,
  transmissoes: [],
  qualidade: lerQualidade(),
  modo: lerModo(),
  modoEscolhidoPeloUsuario: false,

  seletorAberto: false,
  fontes: [],
  tipoDeFonte: "screen",
  fonteEscolhida: null,
  saidas: [],
  audioDisponivel: false,
  audioExcluiProprio: false,
  modoDeAudio: "desconhecido",
  comAudio: true,
  saidaEscolhida: null,

  definirCompartilhando: (sharing) => set({ compartilhando: sharing }),
  definirTransmissoes: (transmissoes) =>
    set((state) => {
      // The first broadcast highlights itself, like on Discord — but
      // a manual choice by the user dictates more.
      if (
        transmissoes.length &&
        !state.modoEscolhidoPeloUsuario &&
        state.modo === "grade"
      )
        return { transmissoes, modo: "destaque" };
      if (!transmissoes.length && state.modo !== "grade")
        return { transmissoes, modo: "grade" };
      return { transmissoes };
    }),
  definirQualidade: (qualidade) => {
    try {
      localStorage.setItem(ARMAZENAMENTO.qualidade, JSON.stringify(qualidade));
    } catch {
      /*
 * no persistence in private mode
 */
    }
    set({ qualidade });
  },
  definirModo: (modo, doUsuario = true) => {
    if (doUsuario) {
      try {
        localStorage.setItem(ARMAZENAMENTO.visualizacao, modo);
      } catch {
        /*
 * no persistence in private mode
 */
      }
    }
    set((state) => ({
      modo,
      modoEscolhidoPeloUsuario: doUsuario || state.modoEscolhidoPeloUsuario,
    }));
  },
  abrirSeletor: ({ fontes, saidas, audioDisponivel, audioExcluiProprio, modoDeAudio }) =>
    set({
      seletorAberto: true,
      fontes,
      saidas,
      audioDisponivel,
      audioExcluiProprio,
      modoDeAudio,
      comAudio: audioDisponivel,
      fonteEscolhida: null,
      tipoDeFonte: fontes.some((f) => f.kind === "screen") ? "screen" : "window",
      saidaEscolhida: saidas.find((s) => s.isDefault)?.id ?? saidas[0]?.id ?? null,
    }),
  // Closing does not unselect: transmission begins after the selector leaves the
  // screen and still need to know which source was stung. Whoever cleans is abrirSeletor.
  fecharSeletor: () => set({ seletorAberto: false }),
  escolherFonte: (fonteEscolhida) => set({ fonteEscolhida }),
  definirTipoDeFonte: (tipoDeFonte) => set({ tipoDeFonte, fonteEscolhida: null }),
  definirComAudio: (comAudio) => set({ comAudio }),
  definirSaida: (saidaEscolhida) => set({ saidaEscolhida }),
}));
