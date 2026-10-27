// Grupos da barra lateral, como no Discord: cada grupo é uma lista de salas —
// voz e texto misturados, na ordem que a pessoa quiser. O layout é do servidor
// (todo mundo vê o mesmo, e só Dono/Administrador edita); o que fica guardado
// aqui é só o cache local, para a lista já aparecer certa na primeira pintura.
// Sala que ainda não foi colocada fica em "Sem grupo", de onde pode ser
// arrastada para qualquer lugar.
import { ARMAZENAMENTO } from "@/config";
import { i18n } from "@/i18n";
import type { GrupoDeSalas, LayoutDasSalas } from "@/types/signaling";

export type { GrupoDeSalas, LayoutDasSalas };

/** Grupo implícito das salas que não estão em nenhum grupo. */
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
 * Layout guardado; `null` quando ainda não há nada (primeira abertura), que é
 * quando os grupos padrão entram. Lixo no armazenamento também vira `null`.
 */
export function lerLayout(): LayoutDasSalas | null {
  try {
    const lido = JSON.parse(
      localStorage.getItem(ARMAZENAMENTO.gruposDasSalas) ?? "null",
    ) as Partial<LayoutDasSalas> | null;
    if (!lido || !Array.isArray(lido.grupos)) return null;
    const vistos = new Set<string>();
    const grupos: GrupoDeSalas[] = [];
    for (const bruto of lido.grupos) {
      const grupo = bruto as Partial<GrupoDeSalas>;
      const id =
        typeof grupo?.id === "string" && grupo.id && grupo.id !== SEM_GRUPO
          ? grupo.id
          : idDeGrupo();
      if (vistos.has(id)) continue;
      vistos.add(id);
      grupos.push({
        id,
        nome: nomeValido(grupo?.nome),
        salas: codigosValidos(grupo?.salas),
        // As exceções do grupo viajam junto (o servidor manda só para quem
        // organiza); aqui é cache, e quem valida de verdade é o servidor.
        ...(grupo?.permissoes && typeof grupo.permissoes === "object"
          ? { permissoes: grupo.permissoes }
          : {}),
      });
    }
    return { grupos, soltas: codigosValidos(lido.soltas) };
  } catch {
    return null;
  }
}

export function salvarLayout(layout: LayoutDasSalas): void {
  try {
    localStorage.setItem(ARMAZENAMENTO.gruposDasSalas, JSON.stringify(layout));
  } catch {
    /* modo privado: vale só nesta sessão */
  }
}

/** Ordem que a versão anterior (voz/texto separados) tinha guardado, se havia. */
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

const porOrdemSalva = <T extends { code: string }>(lista: T[], salva?: string[]): T[] => {
  const posicao = new Map((salva ?? []).map((codigo, indice) => [codigo, indice]));
  const peso = (codigo: string) => posicao.get(codigo) ?? Number.MAX_SAFE_INTEGER;
  return [...lista].sort((a, b) => peso(a.code) - peso(b.code));
};

/** Primeira abertura: duas categorias, salas de voz e canais de texto. */
export function layoutPadrao(salas: { code: string; tipo?: "voz" | "texto" }[]): LayoutDasSalas {
  const antiga = ordemAntiga();
  const voz = porOrdemSalva(
    salas.filter((item) => item.tipo !== "texto"),
    antiga?.voz,
  ).map((item) => item.code);
  const texto = porOrdemSalva(
    salas.filter((item) => item.tipo === "texto"),
    antiga?.texto,
  ).map((item) => item.code);
  const grupos: GrupoDeSalas[] = [];
  if (voz.length)
    grupos.push({
      id: idDeGrupo(),
      nome: i18n.t("rooms.group.defaultVoice"),
      salas: voz,
    });
  if (texto.length)
    grupos.push({
      id: idDeGrupo(),
      nome: i18n.t("rooms.group.defaultText"),
      salas: texto,
    });
  return { grupos, soltas: [] };
}

/** Sala que apareceu depois (criada ou liberada por permissão) fica sem grupo. */
export function encaixarNovas(
  layout: LayoutDasSalas,
  salas: { code: string }[],
): LayoutDasSalas {
  const conhecidas = new Set(layout.soltas);
  for (const grupo of layout.grupos) for (const codigo of grupo.salas) conhecidas.add(codigo);
  const novas = salas.map((item) => item.code).filter((codigo) => !conhecidas.has(codigo));
  if (!novas.length) return layout;
  return { ...layout, soltas: [...layout.soltas, ...novas] };
}

export interface GrupoMontado<T> {
  grupo: GrupoDeSalas;
  itens: T[];
}

/** Junta layout e lista do servidor: só as salas que existem, na ordem salva. */
export function agrupar<T extends { code: string }>(
  layout: LayoutDasSalas,
  salas: T[],
): { grupos: GrupoMontado<T>[]; soltas: T[] } {
  const porCodigo = new Map(salas.map((item) => [item.code, item]));
  const colocadas = new Set<string>();
  const grupos = layout.grupos.map((grupo) => {
    const itens = grupo.salas
      .map((codigo) => porCodigo.get(codigo))
      .filter((item): item is T => Boolean(item));
    for (const item of itens) colocadas.add(item.code);
    return { grupo, itens };
  });
  const soltas: T[] = [];
  for (const codigo of layout.soltas) {
    const item = porCodigo.get(codigo);
    if (!item || colocadas.has(codigo)) continue;
    soltas.push(item);
    colocadas.add(codigo);
  }
  // Rede de segurança: o que ainda não passou por `encaixarNovas` não some.
  for (const item of salas) if (!colocadas.has(item.code)) soltas.push(item);
  return { grupos, soltas };
}

/**
 * Leva a sala para um grupo (ou para "Sem grupo"), no lugar de `antesDe` quando
 * houver — é o que o arraste faz ao passar por cima de outra sala. Passar pelo
 * rótulo do grupo põe no fim.
 */
export function moverSala(
  layout: LayoutDasSalas,
  codigo: string,
  destino: string,
  antesDe?: string,
): LayoutDasSalas {
  const grupoAtual = layout.grupos.find((grupo) => grupo.salas.includes(codigo));
  const listaAtual = grupoAtual
    ? grupoAtual.salas
    : layout.soltas.includes(codigo)
      ? layout.soltas
      : null;
  if (!listaAtual) return layout;
  // Já está exatamente ali: nada muda (e o arraste não fica re-renderizando).
  const seguindo = listaAtual[listaAtual.indexOf(codigo) + 1];
  if ((grupoAtual?.id ?? SEM_GRUPO) === destino && seguindo === antesDe) return layout;

  const grupos = layout.grupos.map((grupo) => ({
    ...grupo,
    salas: grupo.salas.filter((item) => item !== codigo),
  }));
  const soltas = layout.soltas.filter((item) => item !== codigo);
  if (destino === SEM_GRUPO) {
    const indice = antesDe ? soltas.indexOf(antesDe) : -1;
    if (indice >= 0) soltas.splice(indice, 0, codigo);
    else soltas.push(codigo);
    return { ...layout, grupos, soltas };
  }
  const alvo = grupos.find((grupo) => grupo.id === destino);
  if (!alvo) return layout;
  const indice = antesDe ? alvo.salas.indexOf(antesDe) : -1;
  if (indice >= 0) alvo.salas.splice(indice, 0, codigo);
  else alvo.salas.push(codigo);
  return { ...layout, grupos, soltas };
}

/** ↑/↓: sobe ou desce uma posição, dentro do mesmo grupo. */
export function moverNaLista(
  layout: LayoutDasSalas,
  codigo: string,
  passo: -1 | 1,
): LayoutDasSalas {
  const grupo = layout.grupos.find((item) => item.salas.includes(codigo));
  if (grupo) {
    const de = grupo.salas.indexOf(codigo);
    const para = de + passo;
    if (para < 0 || para >= grupo.salas.length) return layout;
    const salas = [...grupo.salas];
    salas.splice(de, 1);
    salas.splice(para, 0, codigo);
    return {
      ...layout,
      grupos: layout.grupos.map((item) =>
        item.id === grupo.id ? { ...item, salas } : item,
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

/** Ctrl+↑/↓: muda de grupo, entrando no fim do grupo vizinho. */
export function moverDeGrupo(
  layout: LayoutDasSalas,
  codigo: string,
  passo: -1 | 1,
): LayoutDasSalas {
  const destinos = [...layout.grupos.map((grupo) => grupo.id), SEM_GRUPO];
  const atual =
    layout.grupos.find((grupo) => grupo.salas.includes(codigo))?.id ??
    (layout.soltas.includes(codigo) ? SEM_GRUPO : null);
  if (!atual) return layout;
  const alvo = destinos[destinos.indexOf(atual) + passo];
  if (!alvo) return layout;
  return moverSala(layout, codigo, alvo);
}

/**
 * Move o grupo inteiro para antes de outro (`antesDe`) ou para o fim, sem ele.
 * As salas não mudam de grupo: muda só a ordem em que os grupos aparecem.
 */
export function moverGrupo(
  layout: LayoutDasSalas,
  id: string,
  antesDe: string | null = null,
): LayoutDasSalas {
  const grupo = layout.grupos.find((item) => item.id === id);
  if (!grupo) return layout;
  const restantes = layout.grupos.filter((item) => item.id !== id);
  if (!antesDe) return { ...layout, grupos: [...restantes, grupo] };
  const indice = restantes.findIndex((item) => item.id === antesDe);
  if (indice < 0) return layout;
  const grupos = [...restantes];
  grupos.splice(indice, 0, grupo);
  return { ...layout, grupos };
}

/** ↑/↓ no cabeçalho do grupo: sobe ou desce uma posição. */
export function moverGrupoNaLista(
  layout: LayoutDasSalas,
  id: string,
  passo: -1 | 1,
): LayoutDasSalas {
  const de = layout.grupos.findIndex((grupo) => grupo.id === id);
  const para = de + passo;
  if (de < 0 || para < 0 || para >= layout.grupos.length) return layout;
  const grupos = [...layout.grupos];
  const [movido] = grupos.splice(de, 1);
  if (!movido) return layout;
  grupos.splice(para, 0, movido);
  return { ...layout, grupos };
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
  nome: string,
): LayoutDasSalas {
  return {
    ...layout,
    grupos: layout.grupos.map((grupo) =>
      grupo.id === id ? { ...grupo, nome: nomeValido(nome, grupo.nome) } : grupo,
    ),
  };
}

/** Apagar o grupo não apaga sala: elas voltam para "Sem grupo". */
export function removerGrupo(layout: LayoutDasSalas, id: string): LayoutDasSalas {
  const grupo = layout.grupos.find((item) => item.id === id);
  if (!grupo) return layout;
  return {
    ...layout,
    grupos: layout.grupos.filter((item) => item.id !== id),
    soltas: [...layout.soltas, ...grupo.salas],
  };
}
