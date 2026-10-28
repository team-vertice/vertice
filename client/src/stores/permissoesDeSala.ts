// State of a room's permissions screen. Whoever talks to the server is
// lib/rooms; here only what arrives and the selected target are combined.
import { create } from "zustand";
import {
  PERMISSOES_DE_SALA,
  type Cargo,
  type PermissaoDeSala,
  type PermissoesDaSala,
  type ValorDePermissao,
} from "@/types/cargos";
import type { MembroDeSala } from "@/types/signaling";

interface EstadoDasPermissoes {
  /**
 * What is open on the screen: a room or a group; null = closed.
 */
  alvo: AlvoDePermissoes | null;
  /**
 * Standard room (Courtyard, Studio, Balcony): cannot be deleted.
 */
  permanente: boolean;
  /**
 * Does the room inherit its group's exceptions? (group: always false)
 */
  herdaGrupo: boolean;
  /**
 * Open Room Group — that's what the legacy switch offers.
 */
  grupo: GrupoDaSala | null;
  carregando: boolean;
  salvando: boolean;
  erro: string | null;
  permissoes: PermissoesDaSala;
  catalogo: { chave: PermissaoDeSala; rotulo: string; descricao: string }[];
  cargos: Cargo[];
  membros: MembroDeSala[];

  abrir: (alvo: AlvoDePermissoes) => void;
  fechar: () => void;
  aplicar: (dados: {
    alvo: AlvoDePermissoes;
    permanente?: boolean;
    herdaGrupo?: boolean;
    grupo?: GrupoDaSala | null;
    permissoes: PermissoesDaSala;
    catalogo?: { chave: PermissaoDeSala; rotulo: string; descricao: string }[];
    cargos: Cargo[];
    membros: MembroDeSala[];
  }) => void;
  definirSalvando: (salvando: boolean) => void;
  definirErro: (erro: string | null) => void;
}

/**
 * Identity of what is open: room (code) or group (id + name).
 */
export interface AlvoDePermissoes {
  tipo: "sala" | "grupo";
  id: string;
  /**
 * Group name; the room is known by code.
 */
  nome?: string;
}

export interface GrupoDaSala {
  id: string;
  nome: string;
  permissoes: PermissoesDaSala;
}

const VAZIO = {
  permanente: false,
  herdaGrupo: false,
  grupo: null,
  carregando: false,
  salvando: false,
  erro: null,
  permissoes: {} as PermissoesDaSala,
  cargos: [] as Cargo[],
  membros: [] as MembroDeSala[],
};

export const usePermissoesDeSala = create<EstadoDasPermissoes>((set) => ({
  alvo: null,
  catalogo: PERMISSOES_DE_SALA,
  ...VAZIO,

  abrir: (alvo) => set({ alvo, catalogo: PERMISSOES_DE_SALA, ...VAZIO, carregando: true }),
  fechar: () => set({ alvo: null, ...VAZIO }),
  aplicar: ({ alvo, permanente, herdaGrupo, grupo, permissoes, catalogo, cargos, membros }) =>
    set((estado) => {
      // Response from another target (screen switched or closed) does not overwrite anything.
      if (!estado.alvo || estado.alvo.tipo !== alvo.tipo || estado.alvo.id !== alvo.id)
        return estado;
      return {
        permanente: Boolean(permanente),
        herdaGrupo: Boolean(herdaGrupo),
        grupo: grupo ?? null,
        carregando: false,
        salvando: false,
        erro: null,
        permissoes: permissoes ?? {},
        catalogo: catalogo?.length ? catalogo : estado.catalogo,
        cargos,
        membros,
      };
    }),
  definirSalvando: (salvando) => set({ salvando }),
  definirErro: (erro) => set({ erro, carregando: false, salvando: false }),
}));

/**
 * Target raw exception: "allow" | "deny" | undefined (inherits).
 */
export const valorDaExcecao = (
  permissoes: PermissoesDaSala,
  alvo: string,
  chave: PermissaoDeSala,
): ValorDePermissao | undefined => permissoes?.[alvo]?.[chave];
