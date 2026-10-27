// Contratos de contas e cargos. Espelham server/contas/: o servidor é
// JavaScript e não compartilha os tipos, então os dois lados andam juntos à mão.

import type { Idioma } from "@/i18n/idiomas";

export type Permissao =
  | "administrador"
  | "gerenciar_cargos"
  | "gerenciar_membros"
  | "moderar_chat"
  | "gerenciar_efeitos"
  | "adicionar_efeitos"
  | "gerenciar_salas";

export interface Cargo {
  id: string;
  nome: string;
  cor: string;
  posicao: number;
  permissoes: Permissao[];
  sistema: boolean;
}

export interface CargoResumido {
  nome: string;
  cor: string;
}

export interface Perfil {
  /** Nulo em convidado, que não tem conta. */
  id: string | null;
  /** Login: é o que se digita para entrar. */
  usuario: string;
  /** Nome que os outros veem (chat, lista de quem enxerga, `@`). */
  exibicao?: string;
  email?: string | null;
  /** Idioma escolhido na conta; nulo = herda o padrão da instância. */
  idioma?: Idioma | null;
  dono: boolean;
  convidado: boolean;
  /** A conta tem senha própria (conta só-Google não tem). */
  comSenha?: boolean;
  /** Prazo para trocar o login; vem calculado do servidor. */
  troca?: TrocaDeUsuario;
  cargos: Cargo[];
  permissoes: Permissao[];
}

/** Quando o login pode mudar de novo. `proximaEm: null` = pode agora. */
export interface TrocaDeUsuario {
  dias: number;
  proximaEm: number | null;
  faltamDias?: number;
}

export interface MembroDoServidor {
  contaId: string;
  usuario: string;
  exibicao?: string;
  email: string | null;
  dono: boolean;
  cargos: Cargo[];
}

/** Catálogo mostrado no editor de cargos; a ordem é a da tela. */
export const PERMISSOES: {
  chave: Permissao;
  rotulo: string;
  descricao: string;
}[] = [
  {
    chave: "administrador",
    rotulo: "Administrador",
    descricao: "Acesso total, exceto mexer no Dono.",
  },
  {
    chave: "gerenciar_cargos",
    rotulo: "Gerenciar cargos",
    descricao: "Criar, editar, apagar e reordenar cargos abaixo do seu.",
  },
  {
    chave: "gerenciar_membros",
    rotulo: "Gerenciar membros",
    descricao: "Dar e tirar cargos abaixo do seu.",
  },
  {
    chave: "moderar_chat",
    rotulo: "Moderar chat",
    descricao: "Fixar e apagar mensagens de qualquer pessoa.",
  },
  {
    chave: "gerenciar_efeitos",
    rotulo: "Gerenciar efeitos",
    descricao: "Apagar efeitos sonoros criados por outras pessoas.",
  },
  {
    chave: "adicionar_efeitos",
    rotulo: "Adicionar efeitos",
    descricao: "Criar novos efeitos sonoros no painel.",
  },
  {
    chave: "gerenciar_salas",
    rotulo: "Gerenciar salas",
    descricao: "Mudar as permissões de acesso e de conversa de qualquer sala.",
  },
];

/** Permissões que só existem dentro de uma sala (estilo Discord). */
export type PermissaoDeSala = "acessar" | "conversar";

/** Ausente = herda. Não existe terceiro valor: evita estado impossível. */
export type ValorDePermissao = "permitir" | "negar";

export type ExcecoesDeSala = Partial<Record<PermissaoDeSala, ValorDePermissao>>;

/** alvo → chave → valor. Alvos: `@all`, `cargo:<id>`, `conta:<id>`. */
export type PermissoesDaSala = Record<string, ExcecoesDeSala>;

export const ALVO_TODOS = "@all";

export const alvoDeCargo = (id: string) => `cargo:${id}`;
export const alvoDeConta = (id: string) => `conta:${id}`;

export const PERMISSOES_DE_SALA: {
  chave: PermissaoDeSala;
  rotulo: string;
  descricao: string;
}[] = [
  {
    chave: "acessar",
    rotulo: "Acessar a sala",
    descricao: "Ver a sala na lista, entrar na chamada e ler o chat.",
  },
  {
    chave: "conversar",
    rotulo: "Enviar mensagens",
    descricao: "Escrever e mandar arquivos no chat desta sala.",
  },
];

export const CORES_DE_CARGO = [
  "#c7f277",
  "#f0c674",
  "#ef806b",
  "#8ab4f8",
  "#c58af9",
  "#8e938e",
] as const;

export function podeNoPerfil(
  perfil: Perfil | null,
  chave: Permissao,
): boolean {
  if (!perfil) return false;
  return perfil.dono || perfil.permissoes.includes(chave);
}
