// Comandos que os bots de cada canal anunciam, para o autocompletar do
// compositor. Mesma ideia da store de pessoas: uma lista por sala, e quem fala
// com o socket é lib/salas/comandos.
import { create } from "zustand";
import type { BotComComandos } from "@/types/signaling";

interface EstadoDosComandos {
  /** Por código de sala: os bots que escrevem nela e o que eles anunciam. */
  listas: Record<string, BotComComandos[]>;
  /** Salas cuja resposta ainda não chegou. */
  carregando: Record<string, boolean>;

  carregar: (code: string) => void;
  aplicar: (code: string, bots: BotComComandos[]) => void;
  esquecer: (code: string) => void;
  limpar: () => void;
}

export const useComandos = create<EstadoDosComandos>((set) => ({
  listas: {},
  carregando: {},

  carregar: (code) =>
    set((estado) => ({ carregando: { ...estado.carregando, [code]: true } })),

  aplicar: (code, bots) =>
    set((estado) => ({
      listas: { ...estado.listas, [code]: bots },
      carregando: { ...estado.carregando, [code]: false },
    })),

  esquecer: (code) =>
    set((estado) => {
      const listas = { ...estado.listas };
      const carregando = { ...estado.carregando };
      delete listas[code];
      delete carregando[code];
      return { listas, carregando };
    }),

  limpar: () => set({ listas: {}, carregando: {} }),
}));

/** Os prefixos de comando que valem neste canal (`!`, `?`…), sem repetir. */
export const prefixosDoCanal = (bots: BotComComandos[] | undefined): string[] => [
  ...new Set((bots ?? []).map((bot) => bot.prefixo).filter((p): p is string => Boolean(p))),
];
