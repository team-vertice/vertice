// Chat contracts per room. Mirror server/chat/: the server is JavaScript and
// does not share types, so the two sides go together by hand.

export type TipoDoItem = "texto" | "arquivo" | "voz";

export interface AnexoDoChat {
  nome: string;
  mime: string;
  tamanho: number;
  /**
 * Relative to the server, already signed: valid directly in an <img> or <audio>.
 */
  url: string;
}

/**
 * Preview of the first link of the message, fetched by the server.
 */
export interface PreviaDeLink {
  url: string;
  titulo: string | null;
  descricao: string | null;
  imagem: string | null;
  site: string;
}

/**
 * Deletion tombstone: the trace remains, the content does not.
 */
export interface MensagemExcluidaDoChat {
  id: string;
  autor: string;
  /**
 * Account of who wrote; null in guest and in old message.
 */
  autorId?: string | null;
  /**
 * The writer is a bot (server/bots/): the item shows the badge.
 */
  autorBot?: boolean;
  criadaEm: number;
  excluidaEm: number;
}

export interface MensagemDoChat {
  id: string;
  autor: string;
  /**
 * Account of who wrote; null in guest and in old message.
 */
  autorId?: string | null;
  /**
 * The writer is a bot (server/bots/): the item shows the badge.
 */
  autorBot?: boolean;
  tipo: TipoDoItem;
  texto: string | null;
  criadaEm: number;
  fixadaEm: number | null;
  fixadaPor: string | null;
  arquivo: AnexoDoChat | null;
  /**
 * Arrives after the message (chat:previa); missing in old messages.
 */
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
 * It only arrives for those who have been marked, wherever they are (another room, no
 * room). The server resolves who views the channel and who is online; here only if
 * deliver the notice.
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
