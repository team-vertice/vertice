// Catalog of permissions and job hierarchy rules. Pure module: no you know database, WebSocket
// or HTTP — that's what the rule tests exercise.
export const CARGO_ADMINISTRADOR = "administrador";
export const CARGO_MODERADOR = "moderador";
export const CARGO_MEMBRO = "membro";

export const POSICAO_DO_DONO = 1000;

export const PERMISSOES = [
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

export const CHAVES_DE_PERMISSAO = PERMISSOES.map((item) => item.chave);

export function lerPermissoes(bruto) {
  try {
    const list = Array.isArray(bruto) ? bruto : JSON.parse(bruto ?? "[]");
    if (!Array.isArray(list)) return [];
    return [...new Set(list.filter((key) => CHAVES_DE_PERMISSAO.includes(key)))];
  } catch {
    return [];
  }
}

/** `administrador` implies all the others, without storing them all. */
export function expandirPermissoes(permissions) {
  const list = lerPermissoes(permissions);
  return list.includes("administrador")
    ? [...CHAVES_DE_PERMISSAO]
    : list;
}

export function pode(permissions, key) {
  const list = expandirPermissoes(permissions);
  return list.includes(key);
}

/**
 * Effective role of a profile; the Owner is above any role.
 */
export function posicaoDoPerfil(perfil) {
  if (!perfil) return 0;
  if (perfil.dono) return POSICAO_DO_DONO;
  return Math.max(
    0,
    ...(perfil.cargos ?? []).map((role) => Number(role.posicao) || 0),
  );
}

export function cargoPublico(linha) {
  if (!linha) return null;
  return {
    id: linha.id,
    nome: linha.nome,
    cor: linha.cor,
    posicao: Number(linha.posicao) || 0,
    permissoes: lerPermissoes(linha.permissoes),
    sistema: Boolean(linha.sistema),
  };
}

/** The profile's highest role, for the sidebar badge. */
export function cargoPrincipal(perfil) {
  if (!perfil) return null;
  if (perfil.dono) return { nome: "Dono", cor: "#f0c674", dono: true };
  const ordenados = [...(perfil.cargos ?? [])].sort(
    (a, b) => Number(b.posicao) - Number(a.posicao),
  );
  const first = ordenados[0];
  return first
    ? {
        id: first.id,
        nome: first.nome,
        cor: first.cor,
        sistema: Boolean(first.sistema),
      }
    : null;
}

/**
 * Acceptable job title: no controls, 1–32 characters.
 */
export function limparNomeDeCargo(bruto) {
  return String(bruto ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 32);
}

export function corValida(bruto) {
  return /^#[0-9a-fA-F]{6}$/.test(String(bruto ?? ""));
}
