// Chosen shortcut keys. Stored in this machine; who executes them is the
// hook useAtalhos (global on desktop, on page in browser).
import { create } from "zustand";
import { ARMAZENAMENTO } from "@/config";
import type { AcaoDeAtalho } from "@/lib/shortcuts/shortcuts";

export type MapaDeAtalhos = Record<AcaoDeAtalho, string | null>;

// The same as Discord: those who come from there already have their fingers trained.
// "Only the sound" starts without a key: an obvious pattern (Ctrl+Shift+S) would be taken from the
// entire system, and is the "save as" of almost every program.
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
    /*
 * damaged or without access: the defaults remain
 */
  }
  return { ...ATALHOS_PADRAO };
}

interface EstadoDosAtalhos {
  atalhos: MapaDeAtalhos;
  /**
 * Shortcut that the system refused (in use by another program), by action.
 */
  recusados: Partial<Record<AcaoDeAtalho, string>>;
  /**
 * Saving a new combination: Shortcuts are suspended in the meantime.
 */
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
  definir: (acao, shortcut) =>
    set((state) => {
      // The same combination in two actions would make one tighten both.
      const atalhos = { ...state.atalhos };
      for (const other of Object.keys(atalhos) as AcaoDeAtalho[])
        if (other !== acao && shortcut && atalhos[other] === shortcut) atalhos[other] = null;
      atalhos[acao] = shortcut;
      try {
        localStorage.setItem(ARMAZENAMENTO.atalhos, JSON.stringify(atalhos));
      } catch {
        /*
 * private mode: valid only in this session
 */
      }
      return { atalhos };
    }),
  definirRecusados: (recusados) => set({ recusados }),
}));
