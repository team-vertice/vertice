/** Iniciais para o avatar: primeira letra de cada palavra, no máximo duas. */
export function iniciais(nome: string): string {
  return nome
    .split(" ")
    .map((palavra) => palavra[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
}
