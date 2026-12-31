// Community apps HTTP client: public catalog, package upload and moderation.
import { signalingChannel } from "@/lib/runtime";
import { serverHttpAddress } from "@/lib/signaling/client";
import type { AppCatalogItem } from "@/types/signaling";

export class AppClientError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "AppClientError";
    this.code = code;
  }
}

export interface AppSubmissions {
  canSubmit: boolean;
  canManage: boolean;
  pending: PendingAppSubmission[];
  managed: ManagedCommunityApp[];
}

export interface PendingAppSubmission {
  id: string;
  name: string;
  description?: string;
  version: string;
  icon?: string;
  color?: string;
  minPlayers?: number;
  maxPlayers?: number;
  author?: string;
  submittedAt?: number | null;
  publishedVersion?: string | null;
  disabled?: boolean;
}

export interface ManagedCommunityApp {
  id: string;
  name: string;
  version: string | null;
  icon?: string;
  color?: string;
  author?: string;
  disabled: boolean;
  status: "approved" | "pending" | "disabled";
  publishedVersion?: string | null;
  pendingVersion?: string | null;
  updatedAt?: number | null;
}

export interface AppCatalogResponse {
  version: number;
  revision: number;
  apps: AppCatalogItem[];
}

export interface OfficialAppCatalogResponse {
  version: number;
  revision: number;
  server: AppCatalogItem[];
  community: AppCatalogItem[];
}

function base(): string {
  return serverHttpAddress().replace(/\/$/, "");
}

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = signalingChannel().token;
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

async function readError(response: Response): Promise<AppClientError> {
  const body = (await response.json().catch(() => ({}))) as {
    erro?: string;
    codigo?: string;
  };
  const fallback =
    response.status === 401
      ? "nao-autenticado"
      : response.status === 403
        ? "sem-permissao"
        : response.status === 409
          ? "pending"
          : response.status === 413
            ? "too-large"
            : "invalid";
  return new AppClientError(
    body.codigo ?? fallback,
    body.erro ?? `HTTP ${response.status}`,
  );
}

export async function fetchAppCatalog(): Promise<AppCatalogResponse> {
  const response = await fetch(`${base()}/api/apps`, {
    headers: authHeaders(),
  });
  if (!response.ok) throw await readError(response);
  const body = (await response.json().catch(() => null)) as
    | Partial<AppCatalogResponse>
    | null;
  if (!body || !Array.isArray(body.apps))
    throw new AppClientError("invalid", "The server returned an invalid catalog.");
  return {
    version: Number(body.version) || 1,
    revision: Number(body.revision) || 0,
    apps: body.apps,
  };
}

export async function fetchOfficialAppCatalog(
  force = false,
): Promise<OfficialAppCatalogResponse> {
  const response = await fetch(
    `${base()}/api/apps/official${force ? "?refresh=1" : ""}`,
    {
      headers: { Accept: "application/json" },
    },
  );
  if (!response.ok) throw await readError(response);
  const body = (await response.json().catch(() => null)) as
    | Partial<OfficialAppCatalogResponse>
    | null;
  if (!body)
    throw new AppClientError("invalid", "The server returned an invalid official catalog.");
  return {
    version: Number(body.version) || 1,
    revision: Number(body.revision) || 0,
    server: Array.isArray(body.server) ? body.server : [],
    community: Array.isArray(body.community) ? body.community : [],
  };
}

export async function fetchAppSubmissions(): Promise<AppSubmissions> {
  const response = await fetch(`${base()}/api/apps/submissions`, {
    headers: authHeaders(),
  });
  if (!response.ok) throw await readError(response);
  const body = (await response.json().catch(() => null)) as
    | Partial<AppSubmissions>
    | null;
  if (!body)
    throw new AppClientError("invalid", "The server returned invalid submissions.");
  return {
    canSubmit: Boolean(body.canSubmit),
    canManage: Boolean(body.canManage),
    pending: Array.isArray(body.pending) ? body.pending : [],
    managed: Array.isArray(body.managed) ? body.managed : [],
  };
}

export async function uploadCommunityApp(file: File): Promise<{
  status: "pending" | "approved";
  app?: AppCatalogItem | null;
  pending?: PendingAppSubmission | null;
}> {
  const response = await fetch(`${base()}/api/apps`, {
    method: "POST",
    headers: authHeaders({
      "Content-Type": file.type || "application/zip",
    }),
    body: file,
  });
  if (!response.ok) throw await readError(response);
  const body = (await response.json().catch(() => null)) as {
    status?: "pending" | "approved";
    app?: AppCatalogItem | null;
    pending?: PendingAppSubmission | null;
  } | null;
  return {
    status: body?.status === "approved" ? "approved" : "pending",
    app: body?.app ?? null,
    pending: body?.pending ?? null,
  };
}

export async function approveCommunityApp(id: string): Promise<void> {
  const response = await fetch(
    `${base()}/api/apps/${encodeURIComponent(id)}/approve`,
    { method: "POST", headers: authHeaders() },
  );
  if (!response.ok) throw await readError(response);
}

export async function rejectCommunityApp(id: string): Promise<void> {
  const response = await fetch(
    `${base()}/api/apps/${encodeURIComponent(id)}/reject`,
    { method: "POST", headers: authHeaders() },
  );
  if (!response.ok) throw await readError(response);
}

export async function setCommunityAppDisabled(
  id: string,
  disabled: boolean,
): Promise<void> {
  const response = await fetch(
    `${base()}/api/apps/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ disabled }),
    },
  );
  if (!response.ok) throw await readError(response);
}

export async function removeCommunityApp(id: string): Promise<void> {
  const response = await fetch(
    `${base()}/api/apps/${encodeURIComponent(id)}`,
    { method: "DELETE", headers: authHeaders() },
  );
  if (!response.ok) throw await readError(response);
}
