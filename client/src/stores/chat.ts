// Chat status of the current room: what causes the drawer to yield. Who talks to
// server is lib/chat; here only what arrives gathers.
import { create } from "zustand";
import { ARMAZENAMENTO } from "@/config";
import type {
  MensagemDoChat,
  MensagemDoChatVindaDoServidor,
  MensagemExcluidaDoChat,
  PreviaDeLink,
} from "@/types/chat";

/**
 * "people" lists who sees the room; Only the drawer has this flap.
 */
export type AbaDoChat = "mensagens" | "fixados" | "pessoas";
/**
 * Edge of the screen where the button sticks — and where the drawer opens.
 */
export type LadoDoChat = "esquerda" | "direita" | "topo" | "baixo";
const LADOS: readonly LadoDoChat[] = ["esquerda", "direita", "topo", "baixo"];

const POSICAO_PADRAO = { lado: "direita" as LadoDoChat, posicao: 0.82 };
const prender = (valor: number) => Math.min(1, Math.max(0, valor));

function lerPosicao(): { lado: LadoDoChat; posicao: number } {
  try {
    const guardada = JSON.parse(localStorage.getItem(ARMAZENAMENTO.chatPosicao) ?? "null");
    if (guardada && LADOS.includes(guardada.lado))
      return {
        lado: guardada.lado,
        // `altura` was the name when there was only left and right.
        posicao: prender(Number(guardada.posicao ?? guardada.altura) || 0),
      };
  } catch {
    /*
 * damaged or without access: the default remains
 */
  }
  return { ...POSICAO_PADRAO };
}

/**
 * A sending in progress — disappears when the actual message arrives.
 */
export interface Pendente {
  idLocal: string;
  rotulo: string;
  progresso: number | null;
  erro: string | null;
}

type Historico = Extract<MensagemDoChatVindaDoServidor, { type: "chat:historico" }>;

interface EstadoDoChat {
  aberto: boolean;
  aba: AbaDoChat;
  sala: string | null;
  /**
 * From oldest to newest.
 */
  mensagens: (MensagemDoChat | MensagemExcluidaDoChat)[];
  /**
 * Most recently pinned first. It may have items outside the loaded page.
 */
  fixados: MensagemDoChat[];
  temMais: boolean;
  carregando: boolean;
  pendentes: Pendente[];
  naoLidas: number;
  aviso: string | null;
  lado: LadoDoChat;
  /**
 * Where the button is along the edge, from 0 to 1 (top to bottom
 *  sides, from left to right at the top and bottom).
 */
  posicao: number;
  /**
 * Chat in a separate window, outside the app.
 */
  destacado: boolean;
  /**
 * Chatting in a room without being on the call.
 */
  deFora: boolean;
  espiarSala: (sala: string) => void;
  /**
 * Message whose image is open in the viewer.
 */
  imagemAberta: string | null;
  abrirImagem: (id: string | null) => void;

  posicionar: (lado: LadoDoChat, posicao: number) => void;
  destacar: () => void;
  recolher: () => void;
  abrir: () => void;
  fechar: () => void;
  alternar: () => void;
  escolherAba: (aba: AbaDoChat) => void;
  entrarNaSala: (sala: string | null) => void;
  definirCarregando: (carregando: boolean) => void;
  aplicarHistorico: (historico: Historico) => void;
  receber: (
    mensagem: MensagemDoChat,
    origem: { idLocal?: string; deOutraPessoa: boolean },
  ) => void;
  aplicarFixacao: (mensagem: MensagemDoChat) => void;
  aplicarExclusao: (mensagem: MensagemExcluidaDoChat) => void;
  aplicarPrevia: (id: string, previa: PreviaDeLink) => void;
  remover: (ids: string[]) => void;
  adicionarPendente: (idLocal: string, rotulo: string) => void;
  progredir: (idLocal: string, progresso: number) => void;
  falhar: (idLocal: string, erro: string) => void;
  descartarPendente: (idLocal: string) => void;
  definirAviso: (aviso: string | null) => void;
}

const porCriacao = (
  a: MensagemDoChat | MensagemExcluidaDoChat,
  b: MensagemDoChat | MensagemExcluidaDoChat,
) => a.criadaEm - b.criadaEm || a.id.localeCompare(b.id);
const porFixacao = (a: MensagemDoChat, b: MensagemDoChat) =>
  (b.fixadaEm ?? 0) - (a.fixadaEm ?? 0);

function juntar(
  atuais: (MensagemDoChat | MensagemExcluidaDoChat)[],
  novas: (MensagemDoChat | MensagemExcluidaDoChat)[],
): (MensagemDoChat | MensagemExcluidaDoChat)[] {
  const porId = new Map(atuais.map((m) => [m.id, m]));
  for (const nova of novas) porId.set(nova.id, nova);
  return [...porId.values()].sort(porCriacao);
}

export const useChat = create<EstadoDoChat>((set) => ({
  aberto: false,
  aba: "mensagens",
  sala: null,
  mensagens: [],
  fixados: [],
  temMais: false,
  carregando: false,
  pendentes: [],
  naoLidas: 0,
  aviso: null,
  ...lerPosicao(),
  destacado: false,
  imagemAberta: null,
  deFora: false,
  abrirImagem: (imagemAberta) => set({ imagemAberta }),

  // The drawer starts to show the room being spied on; `aberto` because whoever asked for it wants to see it.
  espiarSala: (sala) =>
    set({
      sala,
      deFora: true,
      aberto: true,
      aba: "mensagens",
      imagemAberta: null,
      mensagens: [],
      fixados: [],
      temMais: false,
      carregando: true,
      pendentes: [],
      naoLidas: 0,
      aviso: null,
    }),

  posicionar: (lado, posicao) => {
    const escolha = { lado, posicao: prender(posicao) };
    try {
      localStorage.setItem(ARMAZENAMENTO.chatPosicao, JSON.stringify(escolha));
    } catch {
      /*
 * private mode: valid only in this session
 */
    }
    set(escolha);
  },
  // Highlighted counts as open: the window is in view, nothing remains unread.
  destacar: () => set({ destacado: true, aberto: true, naoLidas: 0 }),
  recolher: () => set((estado) => (estado.destacado ? { destacado: false, aberto: true } : {})),
  abrir: () => set({ aberto: true, naoLidas: 0 }),
  fechar: () => set({ aberto: false }),
  alternar: () =>
    set((estado) => (estado.aberto ? { aberto: false } : { aberto: true, naoLidas: 0 })),
  escolherAba: (aba) => set({ aba }),

  entrarNaSala: (sala) =>
    set((estado) => ({
      sala,
      deFora: false,
      // There is no chat outside the room — not even in the highlighted window.
      destacado: sala ? estado.destacado : false,
      imagemAberta: null,
      mensagens: [],
      fixados: [],
      temMais: false,
      carregando: Boolean(sala),
      pendentes: [],
      naoLidas: 0,
      aviso: null,
    })),

  definirCarregando: (carregando) => set({ carregando }),

  aplicarHistorico: (historico) =>
    set((estado) => {
      // Response from a room that has already been left behind.
      if (historico.sala !== estado.sala) return {};
      return {
        mensagens: juntar(estado.mensagens, historico.mensagens),
        // The first page has the complete list of pinned items; the following ones, nothing.
        fixados: historico.antesDe ? estado.fixados : [...historico.fixados].sort(porFixacao),
        temMais: historico.temMais,
        carregando: false,
      };
    }),

  receber: (mensagem, { idLocal, deOutraPessoa }) =>
    set((estado) => ({
      mensagens: juntar(estado.mensagens, [mensagem]),
      pendentes: idLocal
        ? estado.pendentes.filter((p) => p.idLocal !== idLocal)
        : estado.pendentes,
      naoLidas: !estado.aberto && deOutraPessoa ? estado.naoLidas + 1 : estado.naoLidas,
    })),

  aplicarFixacao: (mensagem) =>
    set((estado) => {
      const outros = estado.fixados.filter((m) => m.id !== mensagem.id);
      return {
        mensagens: estado.mensagens.map((m) => (m.id === mensagem.id ? mensagem : m)),
        fixados: mensagem.fixadaEm ? [mensagem, ...outros].sort(porFixacao) : outros,
      };
    }),

  aplicarExclusao: (mensagem) =>
    set((estado) => ({
      mensagens: estado.mensagens.map((m) => (m.id === mensagem.id ? mensagem : m)),
      fixados: estado.fixados.filter((m) => m.id !== mensagem.id),
      imagemAberta: estado.imagemAberta === mensagem.id ? null : estado.imagemAberta,
    })),

  aplicarPrevia: (id, previa) =>
    set((estado) => ({
      mensagens: estado.mensagens.map((m) => (m.id === id ? { ...m, previa } : m)),
      fixados: estado.fixados.map((m) => (m.id === id ? { ...m, previa } : m)),
    })),

  remover: (ids) =>
    set((estado) => {
      const fora = new Set(ids);
      return {
        mensagens: estado.mensagens.filter((m) => !fora.has(m.id)),
        fixados: estado.fixados.filter((m) => !fora.has(m.id)),
      };
    }),

  adicionarPendente: (idLocal, rotulo) =>
    set((estado) => ({
      pendentes: [...estado.pendentes, { idLocal, rotulo, progresso: null, erro: null }],
    })),
  progredir: (idLocal, progresso) =>
    set((estado) => ({
      pendentes: estado.pendentes.map((p) => (p.idLocal === idLocal ? { ...p, progresso } : p)),
    })),
  falhar: (idLocal, erro) =>
    set((estado) => ({
      pendentes: estado.pendentes.map((p) => (p.idLocal === idLocal ? { ...p, erro } : p)),
    })),
  descartarPendente: (idLocal) =>
    set((estado) => ({ pendentes: estado.pendentes.filter((p) => p.idLocal !== idLocal) })),
  definirAviso: (aviso) => set({ aviso }),
}));
