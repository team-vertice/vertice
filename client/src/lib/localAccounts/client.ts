// Local account administration. Only the host can list, reset passwords and
// delete other in-memory accounts; the HTTP routes check the session token and
// the host mark on the server.
import { i18n } from "@/i18n";
import { canalDeSinalizacao } from "@/lib/runtime";
import { enderecoHttpDoServidor } from "@/lib/signaling/client";

export interface LocalAccountSummary {
  id: string;
  username: string;
  exibicao?: string;
  current: boolean;
  online: boolean;
  avatar?: string | null;
  avatarMime?: string | null;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = canalDeSinalizacao().token;
  if (!token) throw new Error(i18n.t("auth.account.localOffline"));
  const response = await fetch(`${enderecoHttpDoServidor()}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(body.erro ?? i18n.t("auth.account.localError"));
  return body as T;
}

export async function listLocalAccounts(): Promise<LocalAccountSummary[]> {
  const body = await request<{ contas?: LocalAccountSummary[] }>(
    "/local/contas",
  );
  return Array.isArray(body.contas) ? body.contas : [];
}

export async function changeLocalPassword(
  accountId: string,
  password: string,
): Promise<void> {
  await request(`/local/contas/${accountId}/senha`, {
    method: "POST",
    body: JSON.stringify({ senha: password }),
  });
}

export async function deleteLocalAccount(accountId: string): Promise<void> {
  await request(`/local/contas/${accountId}`, { method: "DELETE" });
}
