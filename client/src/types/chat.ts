// Contratos do chat por sala. Espelham server/chat/: o servidor é JavaScript e
// não compartilha os tipos, então os dois lados andam juntos à mão.

export type TipoDoItem = "texto" | "arquivo" | "voz";

export interface AnexoDoChat {
  nome: string;
  mime: string;
  tamanho: number;
  /** Relativa ao servidor, já assinada: vale direto num <img> ou <audio>. */
  url: string;
}

/** Prévia do primeiro link da mensagem, buscada pelo servidor. */
export interface PreviaDeLink {
  url: string;
  titulo: string | null;
  descricao: string | null;
  imagem: string | null;
  site: string;
}

/** Lápide de exclusão: o rastro fica, o conteúdo não. */
export interface MensagemExcluidaDoChat {
  id: string;
  autor: string;
  /** Conta de quem escreveu; null em visitante e em mensagem antiga. */
  autorId?: string | null;
  /** Quem escreveu é um bot (server/bots/): o item mostra o selo. */
  autorBot?: boolean;
  criadaEm: number;
  excluidaEm: number;
}

export interface MensagemDoChat {
  id: string;
  autor: string;
  /** Conta de quem escreveu; null em visitante e em mensagem antiga. */
  autorId?: string | null;
  /** Quem escreveu é um bot (server/bots/): o item mostra o selo. */
  autorBot?: boolean;
  tipo: TipoDoItem;
  texto: string | null;
  criadaEm: number;
  fixadaEm: number | null;
  fixadaPor: string | null;
  arquivo: AnexoDoChat | null;
  /** Chega depois da mensagem (chat:previa); ausente em mensagens antigas. */
  previa?: PreviaDeLink | null;
  excluidaEm?: never;
}

export type MensagemDoChatVindaDoServidor =
  | {
      type: "chat:historico";
      sala: string;
      antesDe: number | null;
      mensagens: MensagemDoChat[];
      fixados: MensagemDoChat[];
      temMais: boolean;
    }
  | { type: "chat:mensagem"; sala?: string; mensagem: MensagemDoChat; idLocal?: string }
  | {
      /**
       * Chega só para quem foi marcado, esteja onde estiver (outra sala, nenhuma
       * sala). O servidor resolve quem vê o canal e quem está online; aqui só se
       * entrega o aviso.
       */
      type: "chat:mencao";
      id: string;
      de: string;
      sala: { code: string; name: string };
      texto: string;
    }
  | { type: "chat:fixacao"; mensagem: MensagemDoChat }
  | { type: "chat:excluida"; mensagem: MensagemExcluidaDoChat }
  | { type: "chat:previa"; id: string; previa: PreviaDeLink }
  | { type: "chat:removidas"; ids: string[] }
  | { type: "chat:erro"; message: string };

export type MensagemDoChatParaOServidor =
  | { type: "chat:historico"; antesDe?: number; sala?: string }
  | { type: "chat:espiar"; sala: string }
  | { type: "chat:parar-de-espiar" }
  | { type: "chat:enviar"; texto: string; idLocal: string }
  | { type: "chat:fixar"; id: string; fixar: boolean }
  | { type: "chat:apagar"; id: string };
