// When a chat message becomes a notification. Room participants only
// notify: anyone who only reads or writes from outside does not trigger anything, not even with a mention.
// Pure function, without React or browser, to test alone.

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * `@name` as a whole word: "@anabela" and "email@ana.com" do not count.
 */
export function mentionsYou(text: string, myName: string): boolean {
  if (!myName) return false;
  const pattern = new RegExp(`(^|[^\\w@])@${escape(myName)}(?![\\w.-])`, "i");
  return pattern.test(text);
}

/**
 * Does the message mention any of these names? Used for nickname and login: the
 * autocomplete inserts `@login` (short, no space, stable), but whoever writes the
 * handy display name is also calling the same person.
 */
export function mentionsAny(
  text: string,
  names: ReadonlyArray<string | null | undefined>,
): boolean {
  return names.some((name) => (name ? mentionsYou(text, name) : false));
}

export interface MessageToNotify {
  myName: string;
  /**
   * Other names of mine: the `@login` on the account.
   */
  myNames?: ReadonlyArray<string | null | undefined>;
  author: string;
  text: string | null;
  /**
   * Names of whoever is on the call in the room right now.
   */
  participants: string[];
  /**
   * The chat is open and the person is reading it.
   */
  readingThisChat: boolean;
}

export function shouldNotify(message: MessageToNotify): boolean {
  if (message.author === message.myName) return false;
  if (!message.participants.includes(message.author)) return false;
  if (
    message.text &&
    mentionsAny(message.text, [message.myName, ...(message.myNames ?? [])])
  )
    return true;
  return !message.readingThisChat;
}
