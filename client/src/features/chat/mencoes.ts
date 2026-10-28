// Mentions `@` in composer: discover the passage being typed and
// filter who can be called. Pure functions — the component only draws, and the
// test does not need DOM.
import type { PessoaDoCanal } from "@/types/signaling";

export interface MencaoEmCurso {
  /**
 * Where the `@` begins, in the text.
 */
  inicio: number;
  /**
 * What has already been typed after `@` (empty right after it).
 */
  termo: string;
}

// The display name is up to 20 characters: beyond that it is not a mention, it is text.
const TERMO_MAXIMO = 20;

/**
 * The mention snippet around the cursor, or `null`. The `@` is only valid at the beginning of the
 * text or after space — `email@ana.com` is not a mention, and a space after
 * of `@` ends the mention (the name may have space, but then it was already chosen in the
 * list, which inserts the entire name at once).
 */
export function mencaoEmCurso(texto: string, caret: number): MencaoEmCurso | null {
  const ate = Math.max(0, Math.min(caret, texto.length));
  const antes = texto.slice(0, ate);
  const arroba = antes.lastIndexOf("@");
  if (arroba < 0) return null;
  const termo = antes.slice(arroba + 1);
  if (termo.length > TERMO_MAXIMO) return null;
  if (/[\s@]/.test(termo)) return null;
  const anterior = arroba > 0 ? antes[arroba - 1] : "";
  if (anterior && !/\s/.test(anterior)) return null;
  return { inicio: arroba, termo };
}

/**
 * Compare without accent and without box: "joao" thinks "João".
 */
const semAcento = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export interface MencaoSugerida {
  /**
 * Display name: This is what the list shows.
 */
  nome: string;
  /**
 * `@login` — what goes into the text. No space, unique and stable: the handle does not
 * changes when the person changes their display name, so the mention doesn't break.
 */
  handle: string;
  pessoa: PessoaDoCanal;
}

/**
 * Who matches the term: by nickname and login. Whoever is online comes first,
 * because the list is used to call someone who is there now.
 */
export function filtrarMencoes(
  pessoas: PessoaDoCanal[],
  termo: string,
  limite = 6,
): MencaoSugerida[] {
  const busca = semAcento(termo.trim());
  return pessoas
    .map((pessoa) => ({
      pessoa,
      nome: pessoa.exibicao ?? pessoa.usuario,
      handle: pessoa.usuario,
    }))
    .filter(
      ({ nome, handle }) =>
        !busca ||
        semAcento(nome).startsWith(busca) ||
        semAcento(handle).startsWith(busca),
    )
    .sort(
      (a, b) =>
        Number(b.pessoa.online) - Number(a.pessoa.online) ||
        a.nome.localeCompare(b.nome, "pt-BR"),
    )
    .slice(0, limite);
}

/**
 * Swaps the typed excerpt with the chosen mention and tells where the cursor is.
 * The end of the passage is the next space — not the cursor, which may be in the middle of
 * a name that the person started typing.
 */
export function aplicarMencao(
  texto: string,
  mencao: MencaoEmCurso,
  caret: number,
  handle: string,
): { texto: string; caret: number } {
  const antes = texto.slice(0, mencao.inicio);
  const resto = texto.slice(Math.max(caret, mencao.inicio + 1));
  const quebra = resto.search(/[\s@]/);
  const depois = quebra < 0 ? "" : resto.slice(quebra);
  // The space at the end separates the mention from what comes after — but does not duplicate what
  // it was already there.
  const espaco = depois.startsWith(" ") ? "" : " ";
  const inserido = `@${handle}${espaco}`;
  return { texto: `${antes}${inserido}${depois}`, caret: antes.length + inserido.length };
}

export interface PedacoRealcado {
  texto: string;
  /**
 * `null` = common text; `outro`/`minha` = mention of someone/me.
 */
  mencao: null | "outro" | "minha";
}

const escapar = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Separates the text into the mentions that exist (`@handle`) and the rest, for the drawing
 * paint just them. `@` is only valid at the beginning or after space — `email@ana.com`
 * is not a mention — and the handle must end there (otherwise `@ana` would match inside
 * of `@anabela`).
 */
export function realcarMencoes(
  texto: string,
  handles: readonly string[],
  meuHandle?: string | null,
): PedacoRealcado[] {
  const validos = [...new Set(handles.filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  );
  if (!validos.length || !texto.includes("@"))
    return [{ texto, mencao: null }];

  const padrao = new RegExp(
    `(^|[^\\w@])@(${validos.map(escapar).join("|")})(?![\\w.-])`,
    "gi",
  );
  const eu = String(meuHandle ?? "").toLowerCase();
  const pedacos: PedacoRealcado[] = [];
  let ultimo = 0;
  for (const achado of texto.matchAll(padrao)) {
    const inicio = (achado.index ?? 0) + (achado[1]?.length ?? 0);
    const fim = inicio + 1 + (achado[2]?.length ?? 0);
    if (inicio > ultimo)
      pedacos.push({ texto: texto.slice(ultimo, inicio), mencao: null });
    pedacos.push({
      texto: texto.slice(inicio, fim),
      mencao:
        eu && achado[2]?.toLowerCase() === eu ? "minha" : "outro",
    });
    ultimo = fim;
  }
  if (ultimo < texto.length)
    pedacos.push({ texto: texto.slice(ultimo), mencao: null });
  return pedacos;
}
