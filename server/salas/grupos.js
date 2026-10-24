// Layout dos grupos da barra lateral: quem entra em cada grupo e em que ordem.
//
// Vive no servidor (todo mundo vê os mesmos grupos) e só Dono/Administrador
// muda. Aqui ficam só as regras de limpeza — o servidor chama `limparLayout`
// antes de guardar, para um cliente mal-intencionado não encher o banco nem
// repetir sala em dois lugares.
import { limparPermissoesDeSala } from "../contas/permissoes-de-sala.js";

export const NOME_MAXIMO = 30;
export const GRUPOS_MAXIMOS = 30;
export const SALAS_MAXIMAS = 200;
export const SEM_GRUPO = "sem-grupo";

const idValido = /^[A-Za-z0-9_-]{1,32}$/;

const texto = (bruto, max = NOME_MAXIMO) =>
  typeof bruto === "string" ? bruto.trim().slice(0, max) : "";

/**
 * As exceções do grupo. Quem só sabe mover salas manda o layout sem esse campo
 * — nesse caso o que já estava guardado continua valendo, em vez de sumir.
 */
function permissoesDoGrupo(item, anterior) {
  const bruto = item?.permissoes === undefined ? anterior?.permissoes : item.permissoes;
  return limparPermissoesDeSala(bruto);
}

/**
 * Deixa só o que faz sentido: id válido e único, nome com tamanho de gente,
 * código de sala (8 maiúsculas, como o servidor usa), nenhuma sala repetida —
 * cada uma aparece em um lugar só — e as exceções do grupo limpas.
 */
export function limparLayout(bruto, anteriores = []) {
  const grupos = [];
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
    const salas = [];
    for (const code of Array.isArray(item?.salas) ? item.salas : []) {
      if (salas.length >= SALAS_MAXIMAS) break;
      const codigo = anotarSala(code);
      if (codigo) salas.push(codigo);
    }
    const permissoes = permissoesDoGrupo(item, porId.get(id));
    grupos.push({
      id,
      nome: texto(item?.nome) || "Grupo",
      salas,
      // Grupo sem exceção nenhuma não carrega a chave: o layout fica enxuto e
      // quem só quer mover salas não precisa saber que isso existe.
      ...(Object.keys(permissoes).length > 0 ? { permissoes } : {}),
    });
  }

  const soltas = [];
  for (const code of Array.isArray(bruto?.soltas) ? bruto.soltas : []) {
    if (soltas.length >= SALAS_MAXIMAS) break;
    const codigo = anotarSala(code);
    if (codigo) soltas.push(codigo);
  }

  return { grupos, soltas };
}

/** Layout que veio do banco (JSON) — lixo vira `null`, e o cliente monta o padrão. */
export function lerLayoutSalvo(valor) {
  if (!valor) return null;
  try {
    const lido = JSON.parse(valor);
    return lido && Array.isArray(lido.grupos) ? limparLayout(lido) : null;
  } catch {
    return null;
  }
}
