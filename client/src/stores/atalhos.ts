// Teclas de atalho escolhidas. Guardadas nesta máquina; quem as executa é o
// hook useAtalhos (global no desktop, na página no navegador).
import { create } from "zustand";
import { ARMAZENAMENTO } from "@/config";
import type { AcaoDeAtalho } from "@/lib/atalhos/atalhos";

export type MapaDeAtalhos = Record<AcaoDeAtalho, string | null>;

// Os mesmos do Discord: quem vem de lá já tem os dedos treinados.
// "Só o som" começa sem tecla: um padrão óbvio (Ctrl+Shift+S) seria tirado do
// sistema inteiro, e é o "salvar como" de quase todo programa.
export const ATALHOS_PADRAO: MapaDeAtalhos = {
  microfone: "Ctrl+Shift+M",
  som: null,
  audio: "Ctrl+Shift+D",
};

function lerAtalhos(): MapaDeAtalhos {
  try {
    const guardados = JSON.parse(localStorage.getItem(ARMAZENAMENTO.atalhos) ?? "null");
    if (guardados && typeof guardados === "object") {
      const mapa = { ...ATALHOS_PADRAO };
      for (const acao of Object.keys(mapa) as AcaoDeAtalho[])
        if (acao in guardados && (typeof guardados[acao] === "string" || guardados[acao] === null))
          mapa[acao] = guardados[acao];
      return mapa;
    }
  } catch {
    /* estragado ou sem acesso: ficam os padrões */
  }
  return { ...ATALHOS_PADRAO };
}

interface EstadoDosAtalhos {
  atalhos: MapaDeAtalhos;
  /** Atalho que o sistema recusou (em uso por outro programa), por ação. */
  recusados: Partial<Record<AcaoDeAtalho, string>>;
  /** Gravando uma combinação nova: os atalhos ficam suspensos enquanto isso. */
  capturando: boolean;
  definirCapturando: (capturando: boolean) => void;
  definir: (acao: AcaoDeAtalho, atalho: string | null) => void;
  definirRecusados: (recusados: Partial<Record<AcaoDeAtalho, string>>) => void;
}

export const useAtalhos = create<EstadoDosAtalhos>((set) => ({
  atalhos: lerAtalhos(),
  recusados: {},
  capturando: false,
  definirCapturando: (capturando) => set({ capturando }),
  definir: (acao, atalho) =>
    set((estado) => {
      // A mesma combinação em duas ações faria uma apertar as duas.
      const atalhos = { ...estado.atalhos };
      for (const outra of Object.keys(atalhos) as AcaoDeAtalho[])
        if (outra !== acao && atalho && atalhos[outra] === atalho) atalhos[outra] = null;
      atalhos[acao] = atalho;
      try {
        localStorage.setItem(ARMAZENAMENTO.atalhos, JSON.stringify(atalhos));
      } catch {
        /* modo privado: vale só nesta sessão */
      }
      return { atalhos };
    }),
  definirRecusados: (recusados) => set({ recusados }),
}));
