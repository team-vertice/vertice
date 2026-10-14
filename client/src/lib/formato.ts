/** Iniciais para o avatar: primeira letra de cada palavra, no máximo duas. */
export function iniciais(nome: string): string {
  return nome
    .split(" ")
    .map((palavra) => palavra[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/** Tamanho de arquivo legível, com vírgula decimal: "1,5 KB", "25 MB". */
export function formatarTamanho(bytes: number): string {
  const unidades = ["B", "KB", "MB", "GB"];
  let valor = bytes;
  let indice = 0;
  while (valor >= 1024 && indice < unidades.length - 1) {
    valor /= 1024;
    indice += 1;
  }
  const texto = indice === 0 || valor >= 10 ? String(Math.round(valor)) : valor.toFixed(1);
  return `${texto.replace(".", ",")} ${unidades[indice]}`;
}

const doisDigitos = (n: number) => String(n).padStart(2, "0");

/** Hora da mensagem; de outro dia, com a data na frente. */
export function formatarHorario(momento: number, agora = Date.now()): string {
  const data = new Date(momento);
  const hora = `${doisDigitos(data.getHours())}:${doisDigitos(data.getMinutes())}`;
  return data.toDateString() === new Date(agora).toDateString()
    ? hora
    : `${doisDigitos(data.getDate())}/${doisDigitos(data.getMonth() + 1)} ${hora}`;
}
