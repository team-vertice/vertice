// Catálogo de permissões e regras de hierarquia dos cargos. Módulo puro: não
// conhece banco, WebSocket nem HTTP — é o que os testes de regra exercitam.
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
    const lista = Array.isArray(bruto) ? bruto : JSON.parse(bruto ?? "[]");
    if (!Array.isArray(lista)) return [];
    return [...new Set(lista.filter((chave) => CHAVES_DE_PERMISSAO.includes(chave)))];
  } catch {
    return [];
  }
}

/** `administrador` implica todas as outras, sem precisar gravar todas. */
export function expandirPermissoes(permissoes) {
  const lista = lerPermissoes(permissoes);
  return lista.includes("administrador")
    ? [...CHAVES_DE_PERMISSAO]
    : lista;
}

export function pode(permissoes, chave) {
  const lista = expandirPermissoes(permissoes);
  return lista.includes(chave);
}

/** Posição efetiva de um perfil; o Dono fica acima de qualquer cargo. */
export function posicaoDoPerfil(perfil) {
  if (!perfil) return 0;
  if (perfil.dono) return POSICAO_DO_DONO;
  return Math.max(
    0,
    ...(perfil.cargos ?? []).map((cargo) => Number(cargo.posicao) || 0),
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

/** O cargo mais alto do perfil, para a etiqueta na barra lateral. */
export function cargoPrincipal(perfil) {
  if (!perfil) return null;
  if (perfil.dono) return { nome: "Dono", cor: "#f0c674" };
  const ordenados = [...(perfil.cargos ?? [])].sort(
    (a, b) => Number(b.posicao) - Number(a.posicao),
  );
  const primeiro = ordenados[0];
  return primeiro ? { nome: primeiro.nome, cor: primeiro.cor } : null;
}

/** Nome de cargo aceitável: sem controles, 1–32 caracteres. */
export function limparNomeDeCargo(bruto) {
  return String(bruto ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 32);
}

export function corValida(bruto) {
  return /^#[0-9a-fA-F]{6}$/.test(String(bruto ?? ""));
}
