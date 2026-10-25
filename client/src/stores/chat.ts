// Estado do chat da sala atual: o que provoca render na gaveta. Quem fala com o
// servidor é lib/chat; aqui só se junta o que chega.
import { create } from "zustand";
import { ARMAZENAMENTO } from "@/config";
import type {
  MensagemDoChat,
  MensagemDoChatVindaDoServidor,
  MensagemExcluidaDoChat,
  PreviaDeLink,
} from "@/types/chat";

/** "pessoas" lista quem enxerga a sala; só a gaveta tem essa aba. */
export type AbaDoChat = "mensagens" | "fixados" | "pessoas";
/** Borda da tela em que o botão gruda — e de onde a gaveta abre. */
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
        // `altura` era o nome quando só havia esquerda e direita.
        posicao: prender(Number(guardada.posicao ?? guardada.altura) || 0),
      };
  } catch {
    /* estragado ou sem acesso: fica o padrão */
  }
  return { ...POSICAO_PADRAO };
}

/** Um envio em andamento — some quando a mensagem de verdade chega. */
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
  /** Do mais antigo ao mais novo. */
  mensagens: (MensagemDoChat | MensagemExcluidaDoChat)[];
  /** Fixado mais recentemente primeiro. Pode ter itens fora da página carregada. */
  fixados: MensagemDoChat[];
  temMais: boolean;
  carregando: boolean;
  pendentes: Pendente[];
  naoLidas: number;
  aviso: string | null;
  lado: LadoDoChat;
  /** Onde o botão está ao longo da borda, de 0 a 1 (de cima para baixo nas
   *  laterais, da esquerda para a direita no topo e embaixo). */
  posicao: number;
  /** Chat numa janela própria, fora do app. */
  destacado: boolean;
  /** Conversando no chat de uma sala sem estar na chamada dela. */
  deFora: boolean;
  espiarSala: (sala: string) => void;
  /** Mensagem cuja imagem está aberta no visualizador. */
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

  // A gaveta passa a mostrar a sala espiada; `aberto` porque quem pediu quer ver.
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
      /* modo privado: vale só nesta sessão */
    }
    set(escolha);
  },
  // Destacado conta como aberto: a janela está à vista, nada fica não lido.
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
      // Fora de sala não há chat — nem na janela destacada.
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
      // Resposta de uma sala que já ficou para trás.
      if (historico.sala !== estado.sala) return {};
      return {
        mensagens: juntar(estado.mensagens, historico.mensagens),
        // A primeira página traz a lista completa de fixados; as seguintes, nada.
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
