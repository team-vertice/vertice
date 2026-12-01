// The temporary name, remembered in a cookie: those who have already entered do not need to type
// it again on each opening. A cookie, not localStorage, because localStorage is
// separated by port — and the embedded server sometimes comes up on another port —,
// while the cookie is valid for the whole address.
const COOKIE = "vertice_nome";
const ONE_YEAR = 365 * 24 * 60 * 60;

export function rememberedName(): string | null {
  for (const pair of document.cookie.split("; ")) {
    const [key, ...rest] = pair.split("=");
    if (key !== COOKIE) continue;
    try {
      return decodeURIComponent(rest.join("=")) || null;
    } catch {
      return null;
    }
  }
  return null;
}

export function rememberName(name: string): void {
  document.cookie = `${COOKIE}=${encodeURIComponent(name)}; max-age=${ONE_YEAR}; path=/; samesite=lax`;
}

export function forgetName(): void {
  document.cookie = `${COOKIE}=; max-age=0; path=/; samesite=lax`;
}
