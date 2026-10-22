// Quando uma mensagem do chat vira notificação. Só participantes da sala
// notificam: quem só lê ou escreve de fora não dispara nada, nem com menção.
// Função pura, sem React nem navegador, para testar sozinha.

const escapar = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `@nome` como palavra inteira: "@anabela" e "email@ana.com" não contam. */
export function mencionaVoce(texto: string, meuNome: string): boolean {
  if (!meuNome) return false;
  const padrao = new RegExp(`(^|[^\\w@])@${escapar(meuNome)}(?![\\w.-])`, "i");
  return padrao.test(texto);
}

export interface MensagemParaAvisar {
  meuNome: string;
  autor: string;
  texto: string | null;
  /** Nomes de quem está na chamada da sala agora. */
  participantes: string[];
  /** O chat está aberto e a pessoa está lendo ele. */
  lendoEsteChat: boolean;
}

export function deveNotificar(m: MensagemParaAvisar): boolean {
  if (m.autor === m.meuNome) return false;
  if (!m.participantes.includes(m.autor)) return false;
  if (m.texto && mencionaVoce(m.texto, m.meuNome)) return true;
  return !m.lendoEsteChat;
}
