// Catalog of permissions and role hierarchy rules. Pure module: it does not know database,
// WebSocket or HTTP — that is what the rule tests exercise.
export const ADMIN_ROLE = "administrador";
export const MODERATOR_ROLE = "moderador";
export const MEMBER_ROLE = "membro";

export const OWNER_POSITION = 1000;

export const PERMISSIONS = [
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
    chave: "banir_membros",
    rotulo: "Banir membros",
    descricao: "Banir pelo IP e apagar o conteúdo da pessoa no servidor.",
  },
  {
    chave: "silenciar_membros",
    rotulo: "Silenciar membros",
    descricao: "Mutar o microfone de outra pessoa no servidor.",
  },
  {
    chave: "ensurdecer_membros",
    rotulo: "Ensurdecer membros",
    descricao: "Deixar outra pessoa surda no servidor.",
  },
  {
    chave: "mover_membros",
    rotulo: "Mover membros",
    descricao: "Mover pessoas entre salas de voz.",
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
  {
    chave: "gerenciar_tela_inicial",
    rotulo: "Gerenciar tela inicial",
    descricao: "Editar o destaque, os tópicos e as mídias da tela inicial.",
  },
  {
    chave: "gerenciar_apps",
    rotulo: "Gerenciar aplicativos",
    descricao: "Aprovar, recusar, desativar e remover aplicativos da comunidade.",
  },
];

export const PERMISSION_KEYS = PERMISSIONS.map((item) => item.chave);

export function readPermissions(raw) {
  try {
    const list = Array.isArray(raw) ? raw : JSON.parse(raw ?? "[]");
    if (!Array.isArray(list)) return [];
    return [...new Set(list.filter((key) => PERMISSION_KEYS.includes(key)))];
  } catch {
    return [];
  }
}

/** `administrador` implies all the others, without storing them all. */
export function expandPermissions(permissions) {
  const list = readPermissions(permissions);
  return list.includes("administrador")
    ? [...PERMISSION_KEYS]
    : list;
}

export function can(permissions, key) {
  const list = expandPermissions(permissions);
  return list.includes(key);
}

/**
 * Effective role of a profile; the Owner is above any role.
 */
export function profilePosition(profile) {
  if (!profile) return 0;
  if (profile.dono) return OWNER_POSITION;
  return Math.max(
    0,
    ...(profile.cargos ?? []).map((role) => Number(role.posicao) || 0),
  );
}

export function publicRole(row) {
  if (!row) return null;
  return {
    id: row.id,
    nome: row.nome,
    cor: row.cor,
    posicao: Number(row.posicao) || 0,
    permissoes: readPermissions(row.permissoes),
    sistema: Boolean(row.sistema),
  };
}

/** The profile's highest role, for the sidebar badge. */
export function mainRole(profile) {
  if (!profile) return null;
  if (profile.dono) return { nome: "Dono", cor: "#f0c674", dono: true };
  const sorted = [...(profile.cargos ?? [])].sort(
    (a, b) => Number(b.posicao) - Number(a.posicao),
  );
  const first = sorted[0];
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
 * Acceptable role name: no controls, 1–32 characters.
 */
export function cleanRoleName(raw) {
  return String(raw ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 32);
}

export function validColor(raw) {
  return /^#[0-9a-fA-F]{6}$/.test(String(raw ?? ""));
}
