// Menções `@` no compositor: descobrir o trecho que está sendo digitado e
// filtrar quem pode ser chamado. Funções puras — o componente só desenha, e o
// teste não precisa de DOM.
import type { PessoaDoCanal } from "@/types/signaling";

export interface MencaoEmCurso {
  /** Onde o `@` começa, no texto. */
  inicio: number;
  /** O que já foi digitado depois do `@` (vazio logo depois dele). */
  termo: string;
}

// O nome de exibição vai até 20 caracteres: além disso não é menção, é texto.
const TERMO_MAXIMO = 20;

/**
 * O trecho de menção em torno do cursor, ou `null`. O `@` só vale no começo do
 * texto ou depois de espaço — `email@ana.com` não é menção, e um espaço depois
 * do `@` encerra a menção (o nome pode ter espaço, mas aí já foi escolhido na
 * lista, que insere o nome inteiro de uma vez).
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

/** Compara sem acento e sem caixa: "joao" acha "João". */
const semAcento = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export interface MencaoSugerida {
  /** Nome de exibição: é o que a lista mostra. */
  nome: string;
  /**
   * `@login` — o que entra no texto. Sem espaço, único e estável: o handle não
   * muda quando a pessoa troca o nome de exibição, então a menção não quebra.
   */
  handle: string;
  pessoa: PessoaDoCanal;
}

/**
 * Quem casa com o termo: pelo nick e pelo login. Quem está online vem primeiro,
 * porque a lista serve para chamar alguém que está ali agora.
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
 * Troca o trecho digitado pela menção escolhida e diz onde o cursor fica.
 * O fim do trecho é o próximo espaço — não o cursor, que pode estar no meio de
 * um nome que a pessoa começou a digitar.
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
  // O espaço no fim separa a menção do que vier depois — mas não duplica o que
  // já estava lá.
  const espaco = depois.startsWith(" ") ? "" : " ";
  const inserido = `@${handle}${espaco}`;
  return { texto: `${antes}${inserido}${depois}`, caret: antes.length + inserido.length };
}

export interface PedacoRealcado {
  texto: string;
  /** `null` = texto comum; `outro`/`minha` = menção a alguém/a mim. */
  mencao: null | "outro" | "minha";
}

const escapar = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Separa o texto nas menções que existem (`@handle`) e no resto, para o desenho
 * pintar só elas. O `@` só vale no começo ou depois de espaço — `email@ana.com`
 * não é menção — e o handle precisa terminar ali (senão `@ana` casaria dentro
 * de `@anabela`).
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
