import { canalDeSinalizacao } from "@/lib/runtime";
import { enderecoHttpDoServidor } from "@/lib/signaling/client";
import type { Theme } from "@/types/theme";

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const token = canalDeSinalizacao().token;
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

function base(): string {
  return enderecoHttpDoServidor();
}

async function json<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      (body as { error?: string; erro?: string }).error ??
        (body as { erro?: string }).erro ??
        `HTTP ${response.status}`,
    );
  return body as T;
}

export async function listAccountThemes(): Promise<Theme[]> {
  const response = await fetch(`${base()}/api/themes/account`, {
    headers: headers({ Accept: "application/json" }),
  });
  const body = await json<{ themes?: Theme[] }>(response);
  return body.themes ?? [];
}

export async function createAccountTheme(
  theme: Theme,
): Promise<Theme> {
  const response = await fetch(`${base()}/api/themes/account`, {
    method: "POST",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify(theme),
  });
  const body = await json<{ theme: Theme }>(response);
  return body.theme;
}

export async function updateAccountTheme(
  id: string,
  theme: Theme,
): Promise<Theme> {
  const response = await fetch(
    `${base()}/api/themes/account/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: headers({ "Content-Type": "application/json" }),
      body: JSON.stringify(theme),
    },
  );
  const body = await json<{ theme: Theme }>(response);
  return body.theme;
}

export async function deleteAccountTheme(id: string): Promise<void> {
  const response = await fetch(
    `${base()}/api/themes/account/${encodeURIComponent(id)}`,
    { method: "DELETE", headers: headers() },
  );
  await json(response);
}

export async function uploadAccountAsset(
  themeId: string,
  kind: "background" | "sound",
  slot: string | null,
  blob: Blob,
  mime: string,
): Promise<void> {
  const query = new URLSearchParams({ kind });
  if (slot) query.set("slot", slot);
  const response = await fetch(
    `${base()}/api/themes/account/${encodeURIComponent(themeId)}/asset?${query}`,
    {
      method: "POST",
      headers: headers({ "Content-Type": mime }),
      body: blob,
    },
  );
  await json(response);
}

export async function downloadAccountAsset(url: string): Promise<Blob> {
  const response = await fetch(
    url.startsWith("http") ? url : `${base()}${url}`,
    { headers: headers() },
  );
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.blob();
}
