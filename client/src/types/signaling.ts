// Contratos da sinalização. União discriminada de propósito: deixar de tratar
// uma mensagem passa a ser erro de compilação, e foi exatamente aí (mensagem
// inesperada, estado divergente) que nasceram vários bugs do cliente anterior.
import type { Idioma } from "@/i18n/idiomas";
import type { BotaoDeBot, Efeito } from "./domain";
import type {
  Cargo,
  CargoResumido,
  MembroDoServidor,
  Perfil,
  PermissaoDeSala,
  PermissoesDaSala,
  ValorDePermissao,
} from "./cargos";
import type {
  MensagemDoChatParaOServidor,
  MensagemDoChatVindaDoServidor,
} from "./chat";

/** Quem está numa sala, como a barra lateral mostra. */
export interface ParticipanteDaLista {
  id: string;
  name: string;
  account: boolean;
  muted: boolean;
  screenSharing: boolean;
  deafened: boolean;
  /** Cargo mais alto, só para a etiqueta; nulo em servidor local/convidado. */
  cargo?: CargoResumido | null;
  /** É um bot (server/bots/): mostra o selo BOT. */
  bot?: boolean;
}

export interface SalaResumo {
  code: string;
  name: string;
  description: string;
  icon: string;
  /** "texto": o chat ocupa o centro no lugar da chamada. */
  tipo?: "voz" | "texto";
  count: number;
  /** Só isto é público; a senha nunca sai do servidor. */
  protegida?: boolean;
  /** Vazio nas salas com senha: ali só a quantidade é pública. */
  participantes?: ParticipanteDaLista[];
  /** Resolvido pelo servidor para este socket: o compositor depende disto. */
  podeConversar?: boolean;
  /** Dono da sala, Administrador ou `gerenciar_salas`. */
  gerenciar?: boolean;
}

export interface Sala {
  code: string;
  name: string;
  description: string;
  icon: string;
  tipo?: "voz" | "texto";
  protegida?: boolean;
  podeConversar?: boolean;
  gerenciar?: boolean;
}

/** Alvo da tela de permissões: uma conta já cadastrada. */
export interface MembroDeSala {
  contaId: string;
  usuario: string;
  dono: boolean;
}

/** Um grupo de salas na barra lateral, como vai e volta pelo servidor. */
export interface GrupoDeSalas {
  id: string;
  nome: string;
  /** Códigos na ordem em que aparecem; mistura salas de voz e canais. */
  salas: string[];
  /**
   * Exceções do grupo (mesmo formato da sala). Só vem para quem pode
   * organizar, e some quando o grupo não tem nenhuma.
   */
  permissoes?: PermissoesDaSala;
}

export interface LayoutDasSalas {
  grupos: GrupoDeSalas[];
  /** Salas fora de qualquer grupo ("Sem grupo"). */
  soltas: string[];
}

/**
 * Quem enxerga um canal. Vem pronto do servidor: `online` é ter um socket
 * aberto agora; `visitante` é quem entrou sem conta; `cargo` é só a etiqueta.
 */
export interface PessoaDoCanal {
  /** Ausente no visitante, que não tem conta. */
  contaId?: string | null;
  /** Login da conta (ou o nome do visitante). */
  usuario: string;
  /** Nome de exibição: é o que a lista mostra e o que se digita depois do `@`. */
  exibicao?: string;
  dono?: boolean;
  cargo?: CargoResumido | null;
  online: boolean;
  visitante?: boolean;
  /** É um bot (server/bots/), não uma pessoa: a lista mostra o selo BOT. */
  bot?: boolean;
}

/** Comando que um bot anunciou — o autocompletar do compositor usa isto. */
export interface ComandoDeBot {
  nome: string;
  descricao?: string;
}

/** Um bot que escreve no canal, com o prefixo e o que ele anuncia. */
export interface BotComComandos {
  id: string;
  usuario: string;
  exibicao?: string;
  /** Prefixo do canal (`!`); `null` = canal sem prefixo, sem autocompletar. */
  prefixo: string | null;
  comandos: ComandoDeBot[];
}

export interface PeerRemoto {
  id: string;
  name: string;
  account: boolean;
  muted: boolean;
  screenSharing: boolean;
  deafened?: boolean;
  cargo?: CargoResumido | null;
  /** É um bot (server/bots/): mostra o selo BOT. */
  bot?: boolean;
  /** Botões do card, anunciados pelo bot no gateway. */
  botoes?: BotaoDeBot[];
}

export type SinalWebRTC =
  | { type: "offer"; description: RTCSessionDescriptionInit }
  | { type: "answer"; description: RTCSessionDescriptionInit }
  | { type: "candidate"; candidate: RTCIceCandidateInit };

export type MensagemDoServidor =
  | { type: "session"; id: string; token?: string }
  | { type: "ice-config"; servers: RTCIceServer[] }
  | { type: "vertice"; protocolo: number; versao: string }
  | { type: "eco"; t: number }
  | { type: "incompativel"; message: string; protocolo: number; versao: string }
  | { type: "rooms"; rooms: SalaResumo[] }
  | {
      type: "auth-config";
      modo: "local" | "servidor";
      registro: "aberto" | "fechado";
      senhaMinima: number;
      cargos: boolean;
      convidados: boolean;
      google: boolean;
      googleClientId?: string;
      expiracaoAcessoMs: number;
      expiracaoRefreshMs: number;
      expiracaoConvidadoMs?: number;
      /** Dias entre trocas de nome de usuário; 0 = pode trocar sempre. */
      trocaDeUsuarioDias?: number;
    }
  | {
      type: "auth";
      acesso: string;
      expiraEm: number;
      refresh?: string;
      refreshExpiraEm?: number;
      perfil: Perfil;
    }
  | { type: "authenticated"; name: string; account: boolean; perfil?: Perfil }
  | { type: "auth-error"; message: string }
  | { type: "sessao-expirada"; motivo: "expirada" | "revogada" | "reuso" }
  | { type: "google:desafio"; desafio: string }
  | { type: "deslogado" }
  | { type: "conta:perfil"; perfil: Perfil }
  | {
      type: "conta:erro";
      message: string;
      codigo?: string;
      /** Qual mensagem falhou (`cargo:*`, `membro:*`, `conta:*`). */
      origem?: string;
    }
  | { type: "cargo:lista"; cargos: Cargo[]; meuCargoMaximo: number }
  | { type: "cargo:criado" | "cargo:atualizado"; cargo: Cargo }
  | { type: "cargo:removido"; id: string }
  | { type: "membro:lista"; membros: MembroDoServidor[] }
  | { type: "membro:atualizado"; membro: MembroDoServidor }
  | { type: "room-created"; code: string; name?: string; tipo?: "voz" | "texto"; protegida?: boolean; temporaria?: boolean }
  | { type: "senha-necessaria"; code: string; tentativaErrada: boolean; texto?: boolean }
  | { type: "acesso-negado"; code: string; message: string }
  | { type: "acesso-removido"; code: string; message: string }
  | { type: "sala-apagada"; code: string; message: string }
  | {
      type: "sala:permissoes";
      code: string;
      /** Salas padrão (Pátio, Estúdio, Varanda) não podem ser apagadas. */
      permanente?: boolean;
      permissoes: PermissoesDaSala;
      /** A sala está herdando as exceções do grupo? (opção à parte, reversível) */
      herdaGrupo?: boolean;
      /** Grupo em que a sala está, com as exceções dele; null = sem grupo. */
      grupo?: { id: string; nome: string; permissoes: PermissoesDaSala } | null;
      catalogo: { chave: PermissaoDeSala; rotulo: string; descricao: string }[];
      cargos: Cargo[];
      membros: MembroDeSala[];
    }
  | {
      type: "sala:grupo:permissoes";
      grupoId: string;
      nome: string;
      permissoes: PermissoesDaSala;
      catalogo: { chave: PermissaoDeSala; rotulo: string; descricao: string }[];
      cargos: Cargo[];
      membros: MembroDeSala[];
    }
  | { type: "sala:erro"; code?: string; message: string; texto?: boolean }
  | {
      type: "sala:pessoas";
      code: string;
      /** Quem pode ver o canal, online primeiro. */
      pessoas: PessoaDoCanal[];
      /** Só quando o servidor não conseguiu montar a lista. */
      erro?: string;
    }
  | {
      type: "sala:comandos";
      code: string;
      /** Bots que escrevem no canal e estão conectados agora. */
      bots: BotComComandos[];
    }
  | {
      /** Resposta ao clique num botão do card de um bot. */
      type: "bot:acao:resultado";
      bot: string;
      sala: string;
      action: string;
      ok: boolean;
      /** Por que não deu (bot fora do ar, ação que ele não tem…). */
      erro?: string;
    }
  | {
      type: "sala:grupos";
      /** `null` = o servidor ainda não tem grupos; o cliente monta o padrão. */
      layout: LayoutDasSalas | null;
      /** Só Dono/Administrador organiza os grupos. */
      podeEditar: boolean;
    }
  | { type: "room-joined"; room: Sala; peers: PeerRemoto[] }
  | {
      type: "sala-aberta";
      code: string;
      name: string;
      description?: string;
      icon?: string;
      tipo: "texto";
      podeConversar?: boolean;
      gerenciar?: boolean;
    }
  | {
      type: "retomado";
      id: string;
      token?: string;
      name: string;
      account: boolean;
      room: Sala;
      peers: PeerRemoto[];
      perfil?: Perfil;
    }
  | { type: "retomada-falhou" }
  | { type: "peer-joined"; peer: PeerRemoto }
  | { type: "peer-updated"; peer: PeerRemoto }
  | { type: "peer-left"; id: string }
  | { type: "shake"; from: string }
  | { type: "efeito:lista"; efeitos: Efeito[] }
  | { type: "efeito:novo"; efeito: Efeito }
  | { type: "efeito:removido"; id: string }
  | { type: "efeito:tocou"; from: string; id: string; icone: string; texto: string }
  | { type: "signal"; from: string; signal: SinalWebRTC }
  | { type: "ping" }
  | { type: "error"; message: string }
  | MensagemDoChatVindaDoServidor;

export type MensagemDoCliente =
  | { type: "guest"; name: string }
  | { type: "register" | "login"; username: string; password: string }
  | { type: "autenticar"; token: string }
  | { type: "renovar"; refresh: string }
  | { type: "google:desafio"; nonce?: string }
  | { type: "login:google"; credencial: string; desafio: string }
  | { type: "logout" }
  | { type: "conta:exibicao"; exibicao: string }
  | { type: "conta:usuario"; usuario: string; senha: string }
  | { type: "conta:idioma"; idioma: Idioma }
  | { type: "cargo:listar" }
  | { type: "cargo:criar"; nome: string; cor: string; permissoes: string[] }
  | {
      type: "cargo:editar";
      id: string;
      nome?: string;
      cor?: string;
      permissoes?: string[];
    }
  | { type: "cargo:remover"; id: string }
  | { type: "cargo:reordenar"; ids: string[] }
  | { type: "membro:listar" }
  | { type: "membro:cargos"; contaId: string }
  | { type: "membro:atribuir"; contaId: string; cargoId: string }
  | { type: "membro:retirar"; contaId: string; cargoId: string }
  | { type: "retomar"; token: string }
  | { type: "cliente"; protocolo: number; versao: string }
  | { type: "eco"; t: number }
  | { type: "create-room"; code?: string; name?: string; kind?: "voz" | "texto"; password?: string; temporary?: boolean }
  | { type: "join-room"; code: string; password?: string }
  | { type: "sala:permissoes"; code: string }
  | { type: "sala:apagar"; code: string }
  | { type: "sala:abrir"; code: string; password?: string }
  | { type: "sala:pessoas"; code: string }
  | { type: "sala:comandos"; code: string }
  | { type: "bot:acao"; bot: string; sala: string; action: string }
  | { type: "sala:grupos" }
  | { type: "sala:grupos:salvar"; layout: LayoutDasSalas }
  | {
      type: "sala:permissao";
      code: string;
      alvo: string;
      chave: PermissaoDeSala;
      /** null = voltar a herdar. */
      valor: ValorDePermissao | null;
    }
  | {
      type: "sala:grupo:permissoes";
      grupoId: string;
    }
  | {
      type: "sala:grupo:permissao";
      grupoId: string;
      alvo: string;
      chave: PermissaoDeSala;
      /** null = voltar a herdar. */
      valor: ValorDePermissao | null;
    }
  | {
      type: "sala:herdar";
      code: string;
      /** Ligar/desligar a herança do grupo. Reversível a qualquer momento. */
      herdar: boolean;
    }
  | { type: "leave-room" }
  | {
      type: "presence";
      muted: boolean;
      screenSharing: boolean;
      deafened: boolean;
    }
  | { type: "signal"; to: string; signal: SinalWebRTC }
  | { type: "shake"; to?: string }
  | { type: "efeito:listar" }
  | { type: "efeito:tocar"; id: string }
  | { type: "efeito:remover"; id: string }
  | { type: "pong" }
  | MensagemDoChatParaOServidor;
