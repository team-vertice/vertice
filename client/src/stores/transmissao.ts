// Compartilhamento de tela: estado do seletor, qualidade e modo de exibição.
import { create } from "zustand";
import { ARMAZENAMENTO, PADROES } from "@/config";
import type {
  FonteDeCaptura,
  ModoDeVisualizacao,
  Qualidade,
  SaidaDeAudio,
} from "@/types/domain";

function lerQualidade(): Qualidade {
  try {
    const bruto = localStorage.getItem(ARMAZENAMENTO.qualidade);
    return bruto
      ? { ...PADROES.qualidade, ...JSON.parse(bruto) }
      : { ...PADROES.qualidade };
  } catch {
    return { ...PADROES.qualidade };
  }
}

function lerModo(): ModoDeVisualizacao {
  const bruto = localStorage.getItem(ARMAZENAMENTO.visualizacao);
  return bruto === "destaque" || bruto === "transmissao" ? bruto : "grade";
}

interface EstadoDaTransmissao {
  compartilhando: boolean;
  /** Ids de quem está transmitindo vídeo neste momento. */
  transmissoes: string[];
  qualidade: Qualidade;
  modo: ModoDeVisualizacao;
  modoEscolhidoPeloUsuario: boolean;

  seletorAberto: boolean;
  fontes: FonteDeCaptura[];
  tipoDeFonte: "screen" | "window";
  fonteEscolhida: string | null;
  saidas: SaidaDeAudio[];
  audioDisponivel: boolean;
  audioExcluiProprio: boolean;
  modoDeAudio: string;
  comAudio: boolean;
  saidaEscolhida: string | null;

  definirCompartilhando: (ativo: boolean) => void;
  definirTransmissoes: (ids: string[]) => void;
  definirQualidade: (qualidade: Qualidade) => void;
  definirModo: (modo: ModoDeVisualizacao, doUsuario?: boolean) => void;
  abrirSeletor: (dados: {
    fontes: FonteDeCaptura[];
    saidas: SaidaDeAudio[];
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

  definirCompartilhando: (compartilhando) => set({ compartilhando }),
  definirTransmissoes: (transmissoes) =>
    set((estado) => {
      // A primeira transmissão puxa o destaque sozinha, como no Discord — mas
      // uma escolha manual do usuário manda mais.
      if (
        transmissoes.length &&
        !estado.modoEscolhidoPeloUsuario &&
        estado.modo === "grade"
      )
        return { transmissoes, modo: "destaque" };
      if (!transmissoes.length && estado.modo !== "grade")
        return { transmissoes, modo: "grade" };
      return { transmissoes };
    }),
  definirQualidade: (qualidade) => {
    try {
      localStorage.setItem(ARMAZENAMENTO.qualidade, JSON.stringify(qualidade));
    } catch {
      /* sem persistência no modo privado */
    }
    set({ qualidade });
  },
  definirModo: (modo, doUsuario = true) => {
    if (doUsuario) {
      try {
        localStorage.setItem(ARMAZENAMENTO.visualizacao, modo);
      } catch {
        /* sem persistência no modo privado */
      }
    }
    set((estado) => ({
      modo,
      modoEscolhidoPeloUsuario: doUsuario || estado.modoEscolhidoPeloUsuario,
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
  // Fechar não desescolhe: a transmissão começa depois que o seletor sai da
  // tela e ainda precisa saber qual fonte foi picada. Quem limpa é abrirSeletor.
  fecharSeletor: () => set({ seletorAberto: false }),
  escolherFonte: (fonteEscolhida) => set({ fonteEscolhida }),
  definirTipoDeFonte: (tipoDeFonte) => set({ tipoDeFonte, fonteEscolhida: null }),
  definirComAudio: (comAudio) => set({ comAudio }),
  definirSaida: (saidaEscolhida) => set({ saidaEscolhida }),
}));
