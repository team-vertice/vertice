// Chat contracts per room. Mirror server/chat/: the server is JavaScript and
// does not share types, so the two sides go together by hand.

export type ChatItemType = "text" | "file" | "voice";

export interface ChatAttachment {
  /** Original file name, as uploaded. */
  fileName: string;
  mime: string;
  size: number;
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
  title: string | null;
  description: string | null;
  image: string | null;
  site: string;
}

/**
 * Deletion tombstone: the trace remains, the content does not.
 */
export interface DeletedChatMessage {
  id: string;
  author: string;
  /**
 * Account of who wrote; null in guest and in old message.
 */
  authorId?: string | null;
  /**
 * The writer is a bot (server/bots/): the item shows the badge.
 */
  authorIsBot?: boolean;
  createdAt: number;
  deletedAt: number;
}

export interface ChatMessage {
  id: string;
  author: string;
  /**
 * Account of who wrote; null in guest and in old message.
 */
  authorId?: string | null;
  /**
 * The writer is a bot (server/bots/): the item shows the badge.
 */
  authorIsBot?: boolean;
  kind: ChatItemType;
  messageText: string | null;
  createdAt: number;
  pinnedAt: number | null;
  pinnedBy: string | null;
  attachment: ChatAttachment | null;
  /**
 * Arrives after the message (chat:preview); missing in old messages.
 */
  preview?: LinkPreview | null;
  deletedAt?: never;
}

export type ChatMessageFromServer =
  | {
      type: "chat:history";
      room: string;
      before: number | null;
      messages: ChatMessage[];
      pinned: ChatMessage[];
      hasMore: boolean;
    }
  | { type: "chat:message"; room?: string; message: ChatMessage; idLocal?: string }
  | {
      /**
 * It only arrives for those who have been marked, wherever they are (another room, no
 * room). The server resolves who views the channel and who is online; here only if
 * deliver the notice.
 */
      type: "chat:mention";
      id: string;
      from: string;
      room: { code: string; name: string };
      messageText: string;
    }
  | { type: "chat:pinned"; message: ChatMessage }
  | { type: "chat:deleted"; message: DeletedChatMessage }
  | { type: "chat:preview"; id: string; preview: LinkPreview }
  | { type: "chat:removed"; ids: string[] }
  | { type: "chat:error"; message: string };

export type ChatMessageToServer =
  | { type: "chat:history"; before?: number; room?: string }
  | { type: "chat:peek"; room: string }
  | { type: "chat:stop-peeking" }
  | { type: "chat:send"; messageText: string; idLocal: string }
  | { type: "chat:pin"; id: string; pin: boolean }
  | { type: "chat:delete"; id: string };
