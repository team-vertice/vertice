// O chat do lado do cliente: fala o protocolo `chat:*` pelo canal de
// sinalização que já existe e sobe arquivos por HTTP. Depende só da interface
// do canal — não do runtime, nem do WebRTC, nem do áudio.
import { i18n } from "@/i18n";
import { traduzirMensagemDoServidor } from "@/lib/mensagensDoServidor";
import { avisarMencao, avisarSeNecessario } from "@/lib/notificacoes/avisar";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import type { TipoDoItem } from "@/types/chat";
import type { MensagemDoCliente, MensagemDoServidor } from "@/types/signaling";

export interface CanalDoChat {
  aoReceber: (ouvinte: (mensagem: MensagemDoServidor) => void) => () => void;
  enviar: (mensagem: MensagemDoCliente) => void;
  /** Token da sessão atual; autentica o upload. */
  readonly token: string | null;
}

interface Ligacao {
  canal: CanalDoChat;
  meuNome: () => string;
  /** Endereço HTTP do servidor, sem barra no fim. */
  servidor: () => string;
}

let ligacao: Ligacao | null = null;
/** Senhas de salas de texto abertas nesta sessão, para reabrir após uma queda. */
const senhasDeTexto = new Map<string, string>();

const novoIdLocal = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

/**
 * Liga o chat ao canal. Entrar numa sala (ou voltar a ela depois de uma queda)
 * recarrega o histórico; o resto são as mensagens `chat:*`.
 */
export function ligarChat(nova: Ligacao): () => void {
  ligacao = nova;
  const chat = () => useChat.getState();
  const desligar = nova.canal.aoReceber((mensagem) => {
    switch (mensagem.type) {
      case "room-joined":
        chat().entrarNaSala(mensagem.room.code);
        pedirHistorico();
        return;
      case "room-created":
        // Sala de texto criada: o servidor já abre o canal (`sala-aberta`), mas
        // o histórico chega antes — a seleção local precisa estar pronta.
        if (mensagem.tipo === "texto") {
          chat().espiarSala(mensagem.code);
          chat().fechar();
        }
        return;
      case "retomado": {
        // Durante a queda podem ter chegado mensagens: pede tudo de novo.
        const aberta = useChamada.getState().salaDeTexto;
        if (aberta && chat().sala === aberta.code) {
          // Sala de texto: reabre o canal (a sessão de leitura morreu com a
          // conexão) com a senha que já foi usada.
          chat().definirCarregando(true);
          ligacao?.canal.enviar({
            type: "sala:abrir",
            code: aberta.code,
            password: senhasDeTexto.get(aberta.code),
          });
        } else if (chat().deFora && chat().sala) {
          ligacao?.canal.enviar({ type: "chat:espiar", sala: chat().sala! });
          chat().definirCarregando(true);
        } else pedirHistorico();
        return;
      }
      case "rooms": {
        // A sala que eu só lia sumiu da lista: não há mais o que ler.
        const texto = useChamada.getState().salaDeTexto;
        if (texto && !mensagem.rooms.some((r) => r.code === texto.code)) {
          useChamada.getState().definirSalaDeTexto(null);
          if (chat().deFora) deixarDeEspiar();
          return;
        }
        if (chat().deFora && !mensagem.rooms.some((r) => r.code === chat().sala)) deixarDeEspiar();
        return;
      }
      case "chat:historico":
        chat().aplicarHistorico(mensagem);
        return;
      case "chat:mensagem":
        chat().receber(mensagem.mensagem, {
          idLocal: mensagem.idLocal,
          deOutraPessoa: mensagem.mensagem.autor !== nova.meuNome(),
        });
        avisarSeNecessario(mensagem.mensagem);
        return;
      // Menção: o servidor avisa direto quem foi marcado, em qualquer sala.
      case "chat:mencao":
        avisarMencao(mensagem);
        return;
      case "chat:fixacao":
        chat().aplicarFixacao(mensagem.mensagem);
        return;
      case "chat:excluida":
        chat().aplicarExclusao(mensagem.mensagem);
        return;
      case "chat:previa":
        chat().aplicarPrevia(mensagem.id, mensagem.previa);
        return;
      case "chat:removidas":
        chat().remover(mensagem.ids);
        return;
      case "chat:erro":
        chat().definirAviso(traduzirMensagemDoServidor(mensagem.message));
        return;
      // Falhas ao abrir uma sala de texto: a seleção local não pode ficar
      // apontando para uma sala que o servidor não abriu.
      case "senha-necessaria":
      case "sala:erro":
        if (mensagem.texto) {
          chat().entrarNaSala(null);
          chat().fechar();
        }
        return;
      case "acesso-negado":
        if (chat().deFora && chat().sala === mensagem.code) {
          chat().entrarNaSala(null);
          chat().fechar();
        }
        return;
    }
  });
  return () => {
    desligar();
    if (ligacao === nova) ligacao = null;
  };
}

/** Saiu da sala: o chat dela some da tela. */
export function sairDoChat(): void {
  if (useChat.getState().deFora) ligacao?.canal.enviar({ type: "chat:parar-de-espiar" });
  useChat.getState().entrarNaSala(null);
  useChat.getState().fechar();
}

/**
 * Abre uma sala de texto no centro: lê e escreve sem entrar na chamada. O
 * servidor confere acesso/senha e responde `sala-aberta`.
 */
export function abrirSalaDeTexto(codigo: string, senha?: string): void {
  const sala = useChamada.getState().salas.find((item) => item.code === codigo);
  if (!sala || sala.tipo !== "texto") return;
  if (senha) senhasDeTexto.set(codigo, senha);
  useChamada.getState().fecharPedidoDeSenha();
  // O histórico só entra se a sala já estiver escolhida do lado do cliente.
  useChat.getState().espiarSala(codigo);
  useChat.getState().fechar();
  ligacao?.canal.enviar({ type: "sala:abrir", code: codigo, password: senha });
}

/** Fecha a sala de texto e devolve o chat para a sala de voz (se houver). */
export function fecharSalaDeTexto(): void {
  const chamada = useChamada.getState();
  if (!chamada.salaDeTexto) return;
  chamada.definirSalaDeTexto(null);
  const voz = chamada.sala?.code ?? null;
  // Sem sala de voz, o chat volta a não ter sala nenhuma — e a gaveta não
  // reaparece mostrando o canal que acabou de fechar.
  if (useChat.getState().deFora) ligacao?.canal.enviar({ type: "chat:parar-de-espiar" });
  useChat.getState().entrarNaSala(voz);
  if (voz) pedirHistorico();
  else useChat.getState().fechar();
}

/**
 * Abre o chat de uma sala sem entrar na chamada: lê e escreve, só onde o servidor
 * deixa (salas sem senha). A sala em que a pessoa já está abre o chat normal.
 */
export function espiarChat(codigo: string): void {
  const chamada = useChamada.getState();
  // A gaveta toma o lugar da sala de texto, se havia uma aberta: o painel
  // central e a gaveta mostram chats diferentes, e o central ficaria com o
  // errado (o título de um e as mensagens do outro).
  if (chamada.salaDeTexto) chamada.definirSalaDeTexto(null);
  if (chamada.sala?.code === codigo) {
    // É a sala em que estou: o chat dela no lugar de qualquer leitura de fora.
    if (useChat.getState().deFora) deixarDeEspiar();
    useChat.getState().abrir();
    return;
  }
  useChat.getState().espiarSala(codigo);
  ligacao?.canal.enviar({ type: "chat:espiar", sala: codigo });
}

/**
 * Termina a leitura de fora: volta ao chat da sala em que a pessoa está, ou,
 * se não está em nenhuma, fecha a gaveta.
 */
export function deixarDeEspiar(): void {
  ligacao?.canal.enviar({ type: "chat:parar-de-espiar" });
  const minha = useChamada.getState().sala?.code ?? null;
  useChat.getState().entrarNaSala(minha);
  if (minha) pedirHistorico();
  else useChat.getState().fechar();
}

/** Fechar a gaveta: quem estava só lendo de fora também deixa de ler. */
export function fecharChat(): void {
  if (useChat.getState().deFora) deixarDeEspiar();
  useChat.getState().fechar();
}

export function pedirHistorico(antesDe?: number): void {
  const { deFora, sala } = useChat.getState();
  if (antesDe) useChat.getState().definirCarregando(true);
  const lendo = deFora && sala ? { sala } : {};
  ligacao?.canal.enviar(antesDe ? { type: "chat:historico", antesDe, ...lendo } : { type: "chat:historico", ...lendo });
}

export function carregarMaisAntigas(): void {
  const primeira = useChat.getState().mensagens[0];
  if (primeira) pedirHistorico(primeira.criadaEm);
}

export function enviarTexto(texto: string): void {
  const limpo = texto.trim();
  if (!limpo) return;
  ligacao?.canal.enviar({ type: "chat:enviar", texto: limpo, idLocal: novoIdLocal() });
}

export function fixar(id: string, fixar: boolean): void {
  ligacao?.canal.enviar({ type: "chat:fixar", id, fixar });
}

/** Só quem enviou pode pedir a exclusão; o servidor confirma a permissão. */
export function apagar(id: string): void {
  ligacao?.canal.enviar({ type: "chat:apagar", id });
}

/** A URL que vem do servidor é relativa a ele, não à página. */
export function urlDoArquivo(relativa: string): string {
  return `${ligacao?.servidor() ?? ""}${relativa}`;
}

/**
 * Sobe um arquivo (ou uma gravação de voz) para a sala. O progresso aparece na
 * gaveta como item "enviando"; quando o servidor anuncia a mensagem, ela
 * substitui o pendente pelo id local.
 */
export function enviarArquivo(
  arquivo: Blob,
  nome: string,
  tipo: Exclude<TipoDoItem, "texto"> = "arquivo",
): Promise<void> {
  const chat = useChat.getState();
  const idLocal = novoIdLocal();
  chat.adicionarPendente(idLocal, nome);
  const atual = ligacao;
  if (!atual?.canal.token) {
    chat.falhar(idLocal, i18n.t("chat.errors.offline"));
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const pedido = new XMLHttpRequest();
    pedido.open("POST", `${atual.servidor()}/chat/arquivos`);
    pedido.setRequestHeader("Authorization", `Bearer ${atual.canal.token}`);
    pedido.setRequestHeader("Content-Type", arquivo.type || "application/octet-stream");
    pedido.setRequestHeader("X-Vertice-Nome", encodeURIComponent(nome));
    pedido.setRequestHeader("X-Vertice-Tipo", tipo);
    pedido.setRequestHeader("X-Vertice-Id-Local", idLocal);
    pedido.upload.onprogress = (evento) => {
      if (evento.lengthComputable)
        useChat.getState().progredir(idLocal, evento.loaded / evento.total);
    };
    pedido.onload = () => {
      if (pedido.status !== 201) {
        let motivo = i18n.t("chat.errors.upload");
        try {
          const erro = JSON.parse(pedido.responseText).erro as
            | string
            | undefined;
          if (erro) motivo = traduzirMensagemDoServidor(erro);
        } catch {
          /* resposta sem corpo */
        }
        useChat.getState().falhar(idLocal, motivo);
      }
      // No sucesso, quem tira o pendente é o anúncio da mensagem na sala.
      resolve();
    };
    pedido.onerror = () => {
      useChat
        .getState()
        .falhar(idLocal, i18n.t("chat.errors.connectionLost"));
      resolve();
    };
    pedido.send(arquivo);
  });
}
