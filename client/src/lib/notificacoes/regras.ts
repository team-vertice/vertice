// When a chat message becomes a notification. Room participants only
// they notify: anyone who only reads or writes from outside does not trigger anything, not even with mention.
// Pure function, without React or browser, to test alone.

const escapar = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * `@nome` as a whole word: "@anabela" and "email@ana.com" do not count.
 */
export function mencionaVoce(texto: string, meuNome: string): boolean {
  if (!meuNome) return false;
  const padrao = new RegExp(`(^|[^\\w@])@${escapar(meuNome)}(?![\\w.-])`, "i");
  return padrao.test(texto);
}

/**
 * Does the message mention any of these names? Used for nickname and login: o
 * autocomplete inserts `@login` (short, no space, stable), but whoever writes the
 * handy display name is also calling the same person.
 */
export function mencionaAlgum(
  texto: string,
  nomes: ReadonlyArray<string | null | undefined>,
): boolean {
  return nomes.some((nome) => (nome ? mencionaVoce(texto, nome) : false));
}

export interface MensagemParaAvisar {
  meuNome: string;
  /**
 * Other names of mine: the `@login` on the account.
 */
  meusNomes?: ReadonlyArray<string | null | undefined>;
  autor: string;
  texto: string | null;
  /**
 * Names of whoever is on the call in the room right now.
 */
  participantes: string[];
  /**
 * The chat is open and the person is reading it.
 */
  lendoEsteChat: boolean;
}

export function deveNotificar(m: MensagemParaAvisar): boolean {
  if (m.autor === m.meuNome) return false;
  if (!m.participantes.includes(m.autor)) return false;
  if (m.texto && mencionaAlgum(m.texto, [m.meuNome, ...(m.meusNomes ?? [])]))
    return true;
  return !m.lendoEsteChat;
}
