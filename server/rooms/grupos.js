// Sidebar group layout: who goes in each group and in what order.
//
// Lives on the server (everyone sees the same groups) and only Owner/Administrator
// changes it. Only the cleanup rules live here — the server calls `limparLayout`
// before saving, so a malicious client cannot fill the database or
// repeat a room in two places.
import { limparPermissoesDeSala } from "../accounts/permissoes-de-sala.js";

export const NOME_MAXIMO = 30;
export const GRUPOS_MAXIMOS = 30;
export const SALAS_MAXIMAS = 200;
export const SEM_GRUPO = "sem-grupo";

const idValido = /^[A-Za-z0-9_-]{1,32}$/;

const texto = (bruto, max = NOME_MAXIMO) =>
  typeof bruto === "string" ? bruto.trim().slice(0, max) : "";

/**
 * The group's exceptions. Someone who only knows how to move rooms sends the layout without this field
 * — in that case what was already stored remains valid, instead of disappearing.
 */
function permissoesDoGrupo(item, anterior) {
  const bruto = item?.permissoes === undefined ? anterior?.permissoes : item.permissoes;
  return limparPermissoesDeSala(bruto);
}

/**
 * Keeps only what makes sense: a valid, unique id, a human-sized name,
 * a room code (8 uppercase letters, as the server uses), no repeated room —
 * each appears in only one place — and the group's exceptions cleaned.
 */
export function limparLayout(bruto, anteriores = []) {
  const groups = [];
  const ids = new Set();
  const usados = new Set();
  const porId = new Map(
    (Array.isArray(anteriores) ? anteriores : []).map((item) => [item?.id, item]),
  );

  const anotarSala = (code) => {
    const codigo = texto(code, 8).toUpperCase();
    if (!codigo || usados.has(codigo) || codigo.length > 8) return null;
    usados.add(codigo);
    return codigo;
  };

  for (const item of Array.isArray(bruto?.grupos) ? bruto.grupos.slice(0, GRUPOS_MAXIMOS) : []) {
    const id = texto(item?.id, 32);
    if (!idValido.test(id) || ids.has(id) || id === SEM_GRUPO) continue;
    ids.add(id);
    const rooms = [];
    for (const code of Array.isArray(item?.salas) ? item.salas : []) {
      if (rooms.length >= SALAS_MAXIMAS) break;
      const codigo = anotarSala(code);
      if (codigo) rooms.push(codigo);
    }
    const permissions = permissoesDoGrupo(item, porId.get(id));
    groups.push({
      id,
      nome: texto(item?.nome) || "Grupo",
      salas: rooms,
      // A group with no exceptions does not carry the key: the layout stays lean and
      // whoever only wants to move rooms does not need to know this exists.
      ...(Object.keys(permissions).length > 0 ? { permissoes: permissions } : {}),
    });
  }

  const soltas = [];
  for (const code of Array.isArray(bruto?.soltas) ? bruto.soltas : []) {
    if (soltas.length >= SALAS_MAXIMAS) break;
    const codigo = anotarSala(code);
    if (codigo) soltas.push(codigo);
  }

  return { grupos: groups, soltas };
}

/** Layout that came from the database (JSON) — garbage becomes `null`, and the client builds the default. */
export function lerLayoutSalvo(value) {
  if (!value) return null;
  try {
    const lido = JSON.parse(value);
    return lido && Array.isArray(lido.grupos) ? limparLayout(lido) : null;
  } catch {
    return null;
  }
}
