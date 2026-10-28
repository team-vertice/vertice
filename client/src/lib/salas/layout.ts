// Sidebar groups, like in Discord: each group is a list of rooms —
// voice and text mixed, in whatever order the person wants. The layout is from the server
// (everyone sees the same, and only the Owner/Administrator edits); what is kept
// here it's just the local cache, so the list appears correctly on the first painting.
// Room that has not yet been placed is in "No group", from where it can be
// dragged anywhere.
import { ARMAZENAMENTO } from "@/config";
import { i18n } from "@/i18n";
import type { GrupoDeSalas, LayoutDasSalas } from "@/types/signaling";

export type { GrupoDeSalas, LayoutDasSalas };

/**
 * Implicit group of rooms that are not in any group.
 */
export const SEM_GRUPO = "sem-grupo";

const NOME_MAXIMO = 30;

export function idDeGrupo(): string {
  return `g-${Math.random().toString(36).slice(2, 9)}`;
}

const nomeValido = (
  bruto: unknown,
  padrao = i18n.t("rooms.group.defaultName"),
): string =>
  (typeof bruto === "string" ? bruto.trim().slice(0, NOME_MAXIMO) : "") || padrao;

const codigosValidos = (bruto: unknown): string[] =>
  Array.isArray(bruto)
    ? bruto.filter((codigo): codigo is string => typeof codigo === "string")
    : [];

/**
 * Saved layout; `null` when there is still nothing (first opening), which is
 * when default groups enter. Trash in storage also becomes `null`.
 */
export function lerLayout(): LayoutDasSalas | null {
  try {
    const lido = JSON.parse(
      localStorage.getItem(ARMAZENAMENTO.gruposDasSalas) ?? "null",
    ) as Partial<LayoutDasSalas> | null;
    if (!lido || !Array.isArray(lido.grupos)) return null;
    const vistos = new Set<string>();
    const groups: GrupoDeSalas[] = [];
    for (const bruto of lido.grupos) {
      const group = bruto as Partial<GrupoDeSalas>;
      const id =
        typeof group?.id === "string" && group.id && group.id !== SEM_GRUPO
          ? group.id
          : idDeGrupo();
      if (vistos.has(id)) continue;
      vistos.add(id);
      groups.push({
        id,
        nome: nomeValido(group?.nome),
        salas: codigosValidos(group?.salas),
        // The exceptions of the group travel together (the server sends only to those who
        // organizes); Here it is cache, and the server is the one who actually validates it.
        ...(group?.permissoes && typeof group.permissoes === "object"
          ? { permissoes: group.permissoes }
          : {}),
      });
    }
    return { grupos: groups, soltas: codigosValidos(lido.soltas) };
  } catch {
    return null;
  }
}

export function salvarLayout(layout: LayoutDasSalas): void {
  try {
    localStorage.setItem(ARMAZENAMENTO.gruposDasSalas, JSON.stringify(layout));
  } catch {
    /*
 * private mode: valid only in this session
 */
  }
}

/**
 * Order that the previous version (separate voice/text) had saved, if any.
 */
function ordemAntiga(): { voz: string[]; texto: string[] } | null {
  try {
    const lido = JSON.parse(
      localStorage.getItem(ARMAZENAMENTO.ordemDasSalas) ?? "null",
    ) as { voz?: unknown; texto?: unknown } | null;
    if (!lido || typeof lido !== "object") return null;
    return { voz: codigosValidos(lido.voz), texto: codigosValidos(lido.texto) };
  } catch {
    return null;
  }
}

const porOrdemSalva = <T extends { code: string }>(list: T[], salva?: string[]): T[] => {
  const posicao = new Map((salva ?? []).map((codigo, indice) => [codigo, indice]));
  const peso = (codigo: string) => posicao.get(codigo) ?? Number.MAX_SAFE_INTEGER;
  return [...list].sort((a, b) => peso(a.code) - peso(b.code));
};

/**
 * First opening: two categories, voice rooms and text channels.
 */
export function layoutPadrao(rooms: { code: string; tipo?: "voz" | "texto" }[]): LayoutDasSalas {
  const antiga = ordemAntiga();
  const voice = porOrdemSalva(
    rooms.filter((item) => item.tipo !== "texto"),
    antiga?.voz,
  ).map((item) => item.code);
  const text = porOrdemSalva(
    rooms.filter((item) => item.tipo === "texto"),
    antiga?.texto,
  ).map((item) => item.code);
  const groups: GrupoDeSalas[] = [];
  if (voice.length)
    groups.push({
      id: idDeGrupo(),
      nome: i18n.t("rooms.group.defaultVoice"),
      salas: voice,
    });
  if (text.length)
    groups.push({
      id: idDeGrupo(),
      nome: i18n.t("rooms.group.defaultText"),
      salas: text,
    });
  return { grupos: groups, soltas: [] };
}

/**
 * Room that appeared later (created or released by permission) is left without a group.
 */
export function encaixarNovas(
  layout: LayoutDasSalas,
  rooms: { code: string }[],
): LayoutDasSalas {
  const conhecidas = new Set(layout.soltas);
  for (const group of layout.grupos) for (const codigo of group.salas) conhecidas.add(codigo);
  const novas = rooms.map((item) => item.code).filter((codigo) => !conhecidas.has(codigo));
  if (!novas.length) return layout;
  return { ...layout, soltas: [...layout.soltas, ...novas] };
}

export interface GrupoMontado<T> {
  grupo: GrupoDeSalas;
  itens: T[];
}

/**
 * Adds layout and server list: only the rooms that exist, in the saved order.
 */
export function agrupar<T extends { code: string }>(
  layout: LayoutDasSalas,
  rooms: T[],
): { grupos: GrupoMontado<T>[]; soltas: T[] } {
  const porCodigo = new Map(rooms.map((item) => [item.code, item]));
  const colocadas = new Set<string>();
  const groups = layout.grupos.map((group) => {
    const itens = group.salas
      .map((codigo) => porCodigo.get(codigo))
      .filter((item): item is T => Boolean(item));
    for (const item of itens) colocadas.add(item.code);
    return { grupo: group, itens };
  });
  const soltas: T[] = [];
  for (const codigo of layout.soltas) {
    const item = porCodigo.get(codigo);
    if (!item || colocadas.has(codigo)) continue;
    soltas.push(item);
    colocadas.add(codigo);
  }
  // Safety net: what hasn't been `encaixarNovas` yet doesn't disappear.
  for (const item of rooms) if (!colocadas.has(item.code)) soltas.push(item);
  return { grupos: groups, soltas };
}

/**
 * Moves the room to a group (or to "No group"), in place of `antesDe` when
 * there is — that's what the drag does when it passes over another room. Go through
 * group label puts at the end.
 */
export function moverSala(
  layout: LayoutDasSalas,
  codigo: string,
  destination: string,
  antesDe?: string,
): LayoutDasSalas {
  const grupoAtual = layout.grupos.find((group) => group.salas.includes(codigo));
  const listaAtual = grupoAtual
    ? grupoAtual.salas
    : layout.soltas.includes(codigo)
      ? layout.soltas
      : null;
  if (!listaAtual) return layout;
  // It's already exactly there: nothing changes (and the drag doesn't keep re-rendering).
  const seguindo = listaAtual[listaAtual.indexOf(codigo) + 1];
  if ((grupoAtual?.id ?? SEM_GRUPO) === destination && seguindo === antesDe) return layout;

  const groups = layout.grupos.map((group) => ({
    ...group,
    salas: group.salas.filter((item) => item !== codigo),
  }));
  const soltas = layout.soltas.filter((item) => item !== codigo);
  if (destination === SEM_GRUPO) {
    const indice = antesDe ? soltas.indexOf(antesDe) : -1;
    if (indice >= 0) soltas.splice(indice, 0, codigo);
    else soltas.push(codigo);
    return { ...layout, grupos: groups, soltas };
  }
  const alvo = groups.find((group) => group.id === destination);
  if (!alvo) return layout;
  const indice = antesDe ? alvo.salas.indexOf(antesDe) : -1;
  if (indice >= 0) alvo.salas.splice(indice, 0, codigo);
  else alvo.salas.push(codigo);
  return { ...layout, grupos: groups, soltas };
}

/**
 * ↑/↓: moves up or down one role within the same group.
 */
export function moverNaLista(
  layout: LayoutDasSalas,
  codigo: string,
  passo: -1 | 1,
): LayoutDasSalas {
  const group = layout.grupos.find((item) => item.salas.includes(codigo));
  if (group) {
    const de = group.salas.indexOf(codigo);
    const para = de + passo;
    if (para < 0 || para >= group.salas.length) return layout;
    const rooms = [...group.salas];
    rooms.splice(de, 1);
    rooms.splice(para, 0, codigo);
    return {
      ...layout,
      grupos: layout.grupos.map((item) =>
        item.id === group.id ? { ...item, salas: rooms } : item,
      ),
    };
  }
  const de = layout.soltas.indexOf(codigo);
  const para = de + passo;
  if (de < 0 || para < 0 || para >= layout.soltas.length) return layout;
  const soltas = [...layout.soltas];
  soltas.splice(de, 1);
  soltas.splice(para, 0, codigo);
  return { ...layout, soltas };
}

/**
 * Ctrl+↑/↓: change group, entering the end of the neighboring group.
 */
export function moverDeGrupo(
  layout: LayoutDasSalas,
  codigo: string,
  passo: -1 | 1,
): LayoutDasSalas {
  const destinos = [...layout.grupos.map((group) => group.id), SEM_GRUPO];
  const atual =
    layout.grupos.find((group) => group.salas.includes(codigo))?.id ??
    (layout.soltas.includes(codigo) ? SEM_GRUPO : null);
  if (!atual) return layout;
  const alvo = destinos[destinos.indexOf(atual) + passo];
  if (!alvo) return layout;
  return moverSala(layout, codigo, alvo);
}

/**
 * Moves the entire group to before another (`antesDe`) or to the end without it.
 * The rooms do not change groups: only the order in which the groups appear changes.
 */
export function moverGrupo(
  layout: LayoutDasSalas,
  id: string,
  antesDe: string | null = null,
): LayoutDasSalas {
  const group = layout.grupos.find((item) => item.id === id);
  if (!group) return layout;
  const restantes = layout.grupos.filter((item) => item.id !== id);
  if (!antesDe) return { ...layout, grupos: [...restantes, group] };
  const indice = restantes.findIndex((item) => item.id === antesDe);
  if (indice < 0) return layout;
  const groups = [...restantes];
  groups.splice(indice, 0, group);
  return { ...layout, grupos: groups };
}

/**
 * ↑/↓ in the group header: move up or down one role.
 */
export function moverGrupoNaLista(
  layout: LayoutDasSalas,
  id: string,
  passo: -1 | 1,
): LayoutDasSalas {
  const de = layout.grupos.findIndex((group) => group.id === id);
  const para = de + passo;
  if (de < 0 || para < 0 || para >= layout.grupos.length) return layout;
  const groups = [...layout.grupos];
  const [movido] = groups.splice(de, 1);
  if (!movido) return layout;
  groups.splice(para, 0, movido);
  return { ...layout, grupos: groups };
}

export function criarGrupo(
  layout: LayoutDasSalas,
  nome = i18n.t("rooms.group.defaultNewName"),
): LayoutDasSalas {
  return {
    ...layout,
    grupos: [
      ...layout.grupos,
      {
        id: idDeGrupo(),
        nome: nomeValido(nome, i18n.t("rooms.group.defaultNewName")),
        salas: [],
      },
    ],
  };
}

export function renomearGrupo(
  layout: LayoutDasSalas,
  id: string,
  name: string,
): LayoutDasSalas {
  return {
    ...layout,
    grupos: layout.grupos.map((group) =>
      group.id === id ? { ...group, nome: nomeValido(name, group.nome) } : group,
    ),
  };
}

/**
 * Deleting the group does not delete the room: they return to "No group".
 */
export function removerGrupo(layout: LayoutDasSalas, id: string): LayoutDasSalas {
  const group = layout.grupos.find((item) => item.id === id);
  if (!group) return layout;
  return {
    ...layout,
    grupos: layout.grupos.filter((item) => item.id !== id),
    soltas: [...layout.soltas, ...group.salas],
  };
}
