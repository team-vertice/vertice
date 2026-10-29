// The temporary name, remembered in a cookie: those who have already entered do not need to type
// again with each opening. Cookie, not localStorage, because localStorage is
// separated by port — and the embedded server sometimes goes up on another port —,
// while the cookie is valid for the entire address.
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

export function lembrarNome(name: string): void {
  document.cookie = `${COOKIE}=${encodeURIComponent(name)}; max-age=${UM_ANO}; path=/; samesite=lax`;
}

export function esquecerNome(): void {
  document.cookie = `${COOKIE}=; max-age=0; path=/; samesite=lax`;
}
