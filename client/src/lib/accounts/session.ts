// What survives reloading the page in published mode: just the refresh token.
// Access JWT remains in memory (15 min) and is renewed with each use.
import { ARMAZENAMENTO } from "@/config";

interface SessaoSalva {
  refresh: string;
  expiraEm: number;
}

export function guardarRefresh(refresh?: string, expiraEm?: number): void {
  if (!refresh || !expiraEm) return;
  try {
    localStorage.setItem(
      ARMAZENAMENTO.sessao,
      JSON.stringify({ refresh, expiraEm }),
    );
  } catch {
    /*
 * private mode: valid only in this session
 */
  }
}

export function lerRefresh(): SessaoSalva | null {
  try {
    const bruto = JSON.parse(
      localStorage.getItem(ARMAZENAMENTO.sessao) ?? "null",
    ) as Partial<SessaoSalva> | null;
    if (
      bruto &&
      typeof bruto.refresh === "string" &&
      typeof bruto.expiraEm === "number" &&
      bruto.expiraEm > Date.now()
    )
      return { refresh: bruto.refresh, expiraEm: bruto.expiraEm };
  } catch {
    /*
 * spoiled: as if there were none
 */
  }
  return null;
}

export function esquecerRefresh(): void {
  try {
    localStorage.removeItem(ARMAZENAMENTO.sessao);
  } catch {
    /*
 * no storage
 */
  }
}

/**
 * Schedule renewal at 80% of validity; return how to cancel.
 */
export function agendarRenovacao(
  expiraEm: number,
  renovar: () => void,
): () => void {
  const restante = Math.max(0, expiraEm - Date.now());
  const id = window.setTimeout(renovar, Math.max(1_000, restante * 0.8));
  return () => window.clearTimeout(id);
}

/**
 * Google nonce: the server stores exactly this single-use value.
 */
export function novoNonce(): string {
  const sorte = globalThis.crypto?.randomUUID?.();
  if (sorte) return sorte.replace(/-/g, "");
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
}
