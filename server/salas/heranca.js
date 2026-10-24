// Permissões de grupo e herança: o grupo guarda exceções como uma sala, e a
// sala que está dentro dele pode herdá-las — ou não. Módulo puro, para os
// testes de regra não precisarem de socket nem de banco.
//
// Quando a sala herda, a conta é por alvo e por chave: a exceção da sala vence
// a do grupo, e o que a sala não fala fica valendo o do grupo. É a mesma ideia
// do Discord com categorias, só que a herança é opcional e reversível.
import { limparPermissoesDeSala } from "../contas/permissoes-de-sala.js";

/** Grupo em que a sala está, se estiver em algum. */
export function grupoDaSala(layout, code) {
  const alvo = String(code ?? "").toUpperCase();
  if (!alvo) return null;
  for (const grupo of layout?.grupos ?? []) {
    if ((grupo.salas ?? []).includes(alvo)) return grupo;
  }
  return null;
}

/**
 * Exceções que valem para a sala: as do grupo (se ela herda) com as próprias
 * por cima. Sem herança, ou sem grupo, é só o que está na sala.
 */
export function permissoesEfetivas(sala, layout) {
  const proprias = limparPermissoesDeSala(sala?.permissoes);
  if (!sala?.herdaGrupo) return proprias;
  const doGrupo = limparPermissoesDeSala(grupoDaSala(layout, sala.code)?.permissoes);
  if (Object.keys(doGrupo).length === 0) return proprias;

  const efetivas = {};
  for (const [alvo, valores] of Object.entries(doGrupo)) efetivas[alvo] = { ...valores };
  for (const [alvo, valores] of Object.entries(proprias)) {
    efetivas[alvo] = { ...(efetivas[alvo] ?? {}), ...valores };
  }
  return efetivas;
}
