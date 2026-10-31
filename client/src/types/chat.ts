// Chat contracts per room. Mirror server/chat/: the server is JavaScript and
// does not share types, so the two sides go together by hand.

export type ChatItemType = "texto" | "arquivo" | "voz";

export interface ChatAttachment {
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
export interface LinkPreview {
  url: string;
  titulo: string | null;
  descricao: string | null;
  imagem: string | null;
  site: string;
}

/**
 * Deletion tombstone: the trace remains, the content does not.
 */
export interface DeletedChatMessage {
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

export interface ChatMessage {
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
  tipo: ChatItemType;
  texto: string | null;
  criadaEm: number;
  fixadaEm: number | null;
  fixadaPor: string | null;
  arquivo: ChatAttachment | null;
  /**
 * Arrives after the message (chat:previa); missing in old messages.
 */
  previa?: LinkPreview | null;
  excluidaEm?: never;
}

export type ChatMessageFromServer =
  | {
      type: "chat:historico";
      sala: string;
      antesDe: number | null;
      mensagens: ChatMessage[];
      fixados: ChatMessage[];
      temMais: boolean;
    }
  | { type: "chat:mensagem"; sala?: string; mensagem: ChatMessage; idLocal?: string }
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
  | { type: "chat:fixacao"; mensagem: ChatMessage }
  | { type: "chat:excluida"; mensagem: DeletedChatMessage }
  | { type: "chat:previa"; id: string; previa: LinkPreview }
  | { type: "chat:removidas"; ids: string[] }
  | { type: "chat:erro"; message: string };

export type ChatMessageToServer =
  | { type: "chat:historico"; antesDe?: number; sala?: string }
  | { type: "chat:espiar"; sala: string }
  | { type: "chat:parar-de-espiar" }
  | { type: "chat:enviar"; texto: string; idLocal: string }
  | { type: "chat:pin"; id: string; pin: boolean }
  | { type: "chat:deleteMessage"; id: string };
