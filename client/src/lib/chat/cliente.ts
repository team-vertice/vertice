// The client-side chat: speaks protocol `chat:*` over the channel
// flag that already exists and uploads files by HTTP. It just depends on the interface
// channel — not the runtime, not WebRTC, not the audio.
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
  /**
 * Current session token; authenticates the upload.
 */
  readonly token: string | null;
}

interface Ligacao {
  canal: CanalDoChat;
  meuNome: () => string;
  /**
 * Server address HTTP, without slash at the end.
 */
  servidor: () => string;
}

let ligacao: Ligacao | null = null;
/**
 * Passwords for text rooms opened this session, to reopen after an outage.
 */
const senhasDeTexto = new Map<string, string>();

const novoIdLocal = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

/**
 * Connect chat to the channel. Entering a room (or returning to it after a fall)
 * reloads history; the rest are the `chat:*` messages.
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
        // Text room created: the server already opens the channel (`sala-aberta`), but
        // the history arrives first — the local selection needs to be ready.
        if (mensagem.tipo === "texto") {
          chat().espiarSala(mensagem.code);
          chat().fechar();
        }
        return;
      case "retomado": {
        // Messages may have arrived during the fall: ask for everything again.
        const aberta = useChamada.getState().salaDeTexto;
        if (aberta && chat().sala === aberta.code) {
          // Text room: reopen the channel (the reading session died with the
          // connection) with the password that has already been used.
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
        // The room I only read in disappeared from the list: there is nothing left to read.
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
      // Mention: the server notifies you directly of who has been tagged, in any room.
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
      // Crashes when opening a text room: local selection cannot stay
      // pointing to a room that the server did not open.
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

/**
 * She left the room: her chat disappears from the screen.
 */
export function sairDoChat(): void {
  if (useChat.getState().deFora) ligacao?.canal.enviar({ type: "chat:parar-de-espiar" });
  useChat.getState().entrarNaSala(null);
  useChat.getState().fechar();
}

/**
 * Open a text room in the center: read and write without joining the call. O
 * server checks access/password and responds `sala-aberta`.
 */
export function abrirSalaDeTexto(codigo: string, senha?: string): void {
  const sala = useChamada.getState().salas.find((item) => item.code === codigo);
  if (!sala || sala.tipo !== "texto") return;
  if (senha) senhasDeTexto.set(codigo, senha);
  useChamada.getState().fecharPedidoDeSenha();
  // The history is only included if the room is already chosen on the client's side.
  useChat.getState().espiarSala(codigo);
  useChat.getState().fechar();
  ligacao?.canal.enviar({ type: "sala:abrir", code: codigo, password: senha });
}

/**
 * Closes the text room and returns the chat to the voice room (if there is one).
 */
export function fecharSalaDeTexto(): void {
  const chamada = useChamada.getState();
  if (!chamada.salaDeTexto) return;
  chamada.definirSalaDeTexto(null);
  const voz = chamada.sala?.code ?? null;
  // Without a voice room, the chat will no longer have a room at all — and the drawer will not
  // reappears showing the channel you just closed.
  if (useChat.getState().deFora) ligacao?.canal.enviar({ type: "chat:parar-de-espiar" });
  useChat.getState().entrarNaSala(voz);
  if (voz) pedirHistorico();
  else useChat.getState().fechar();
}

/**
 * Open a room's chat without joining the call: read and write, only where the server
 * leaves (rooms without password). The room the person is already in opens the normal chat.
 */
export function espiarChat(codigo: string): void {
  const chamada = useChamada.getState();
  // The drawer takes the place of the text room, if there was one open: the panel
  // central and the drawer show different chats, and the central one would have the
  // wrong (the title of one and the messages of the other).
  if (chamada.salaDeTexto) chamada.definirSalaDeTexto(null);
  if (chamada.sala?.code === codigo) {
    // It's the room I'm in: her chat instead of any outside reading.
    if (useChat.getState().deFora) deixarDeEspiar();
    useChat.getState().abrir();
    return;
  }
  useChat.getState().espiarSala(codigo);
  ligacao?.canal.enviar({ type: "chat:espiar", sala: codigo });
}

/**
 * End reading from outside: return to the chat room the person is in, or,
 * If it's not in any, close the drawer.
 */
export function deixarDeEspiar(): void {
  ligacao?.canal.enviar({ type: "chat:parar-de-espiar" });
  const minha = useChamada.getState().sala?.code ?? null;
  useChat.getState().entrarNaSala(minha);
  if (minha) pedirHistorico();
  else useChat.getState().fechar();
}

/**
 * Close the drawer: those who were just reading from the outside also stop reading.
 */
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

/**
 * Only the person who sent it can request deletion; the server confirms the permission.
 */
export function apagar(id: string): void {
  ligacao?.canal.enviar({ type: "chat:apagar", id });
}

/**
 * The URL that comes from the server is relative to it, not the page.
 */
export function urlDoArquivo(relativa: string): string {
  return `${ligacao?.servidor() ?? ""}${relativa}`;
}

/**
 * Upload a file (or a voice recording) to the room. Progress appears in
 * drawer as "sending" item; When the server announces the message, it
 * replaces the pending with the local id.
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
          /*
 * disembodied response
 */
        }
        useChat.getState().falhar(idLocal, motivo);
      }
      // If successful, the person who removes the pendant announces the message in the room.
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
