// State of the Account tab when it is recording: this alone needs to trigger
// render. The profile (login, nickname, term) comes from the server and lives in
// stores/call — duplicating here would give two truths.
import { create } from "zustand";

interface EstadoDaIdentidade {
  salvando: boolean;
  erro: string | null;

  definirSalvando: (salvando: boolean) => void;
  definirErro: (erro: string | null) => void;
  /**
 * End of session: the next person does not see the previous person's error.
 */
  limpar: () => void;
}

export const useIdentidade = create<EstadoDaIdentidade>((set) => ({
  salvando: false,
  erro: null,

  definirSalvando: (salvando) => set({ salvando }),
  definirErro: (error) => set({ erro: error }),
  limpar: () => set({ salvando: false, erro: null }),
}));
