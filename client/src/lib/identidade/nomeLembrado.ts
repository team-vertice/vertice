// O nome temporário, lembrado num cookie: quem já entrou não precisa digitar
// de novo a cada abertura. Cookie, e não localStorage, porque o localStorage é
// separado por porta — e o servidor embutido às vezes sobe noutra porta —,
// enquanto o cookie vale para o endereço inteiro.
const COOKIE = "vertice_nome";
const UM_ANO = 365 * 24 * 60 * 60;

export function nomeLembrado(): string | null {
  for (const par of document.cookie.split("; ")) {
    const [chave, ...resto] = par.split("=");
    if (chave !== COOKIE) continue;
    try {
      return decodeURIComponent(resto.join("=")) || null;
    } catch {
      return null;
    }
  }
  return null;
}

export function lembrarNome(nome: string): void {
  document.cookie = `${COOKIE}=${encodeURIComponent(nome)}; max-age=${UM_ANO}; path=/; samesite=lax`;
}

export function esquecerNome(): void {
  document.cookie = `${COOKIE}=; max-age=0; path=/; samesite=lax`;
}
