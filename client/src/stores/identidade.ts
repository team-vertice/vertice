// Estado da aba Conta quando ela está gravando: só isto precisa provocar
// render. O perfil (login, nick, prazo) vem do servidor e mora em
// stores/chamada — duplicar aqui daria duas verdades.
import { create } from "zustand";

interface EstadoDaIdentidade {
  salvando: boolean;
  erro: string | null;

  definirSalvando: (salvando: boolean) => void;
  definirErro: (erro: string | null) => void;
  /** Fim de sessão: a próxima pessoa não vê o erro da anterior. */
  limpar: () => void;
}

export const useIdentidade = create<EstadoDaIdentidade>((set) => ({
  salvando: false,
  erro: null,

  definirSalvando: (salvando) => set({ salvando }),
  definirErro: (erro) => set({ erro }),
  limpar: () => set({ salvando: false, erro: null }),
}));
