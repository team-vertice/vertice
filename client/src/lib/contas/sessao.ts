// O que sobrevive a recarregar a página no modo publicado: só o refresh token.
// O access JWT fica em memória (15 min) e é renovado a cada uso.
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
    /* modo privado: vale só nesta sessão */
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
    /* estragado: como se não houvesse */
  }
  return null;
}

export function esquecerRefresh(): void {
  try {
    localStorage.removeItem(ARMAZENAMENTO.sessao);
  } catch {
    /* sem armazenamento */
  }
}

/** Agenda a renovação em 80% da validade; devolve como cancelar. */
export function agendarRenovacao(
  expiraEm: number,
  renovar: () => void,
): () => void {
  const restante = Math.max(0, expiraEm - Date.now());
  const id = window.setTimeout(renovar, Math.max(1_000, restante * 0.8));
  return () => window.clearTimeout(id);
}

/** Nonce do Google: o servidor guarda exatamente este valor de uso único. */
export function novoNonce(): string {
  const sorte = globalThis.crypto?.randomUUID?.();
  if (sorte) return sorte.replace(/-/g, "");
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
}
