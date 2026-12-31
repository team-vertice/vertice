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
  hidden?: string[];
}

export interface OfficialAppCatalogResponse {
  version: number;
  revision: number;
  server: AppCatalogItem[];
  community: AppCatalogItem[];
}

export interface AppRatingSummary {
  average: number;
  count: number;
}

export interface AppReview {
  id?: string;
  appId?: string;
  userName?: string;
  displayName?: string;
  rating: number;
  comment?: string;
  createdAt?: number | null;
  updatedAt?: number | null;
  mine?: boolean;
}

export interface AppReviewsResponse {
  appId: string;
  rating: AppRatingSummary;
  reviews: AppReview[];
  myReview: AppReview | null;
}

export interface AppReport {
  id: string;
  appId?: string;
  userName?: string;
  displayName?: string;
  reason: string;
  status?: string;
  createdAt?: number | null;
  updatedAt?: number | null;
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
    ...(Array.isArray((body as { hidden?: unknown }).hidden)
      ? {
          hidden: (body as { hidden: unknown[] }).hidden
            .map((item) => String(item))
            .filter(Boolean),
        }
      : {}),
  };
}

export async function fetchRecentApps(): Promise<{ apps: AppCatalogItem[] }> {
  const response = await fetch(`${base()}/api/apps/recent`, {
    headers: authHeaders({ Accept: "application/json" }),
  });
  if (!response.ok) throw await readError(response);
  const body = (await response.json().catch(() => null)) as
    | { apps?: unknown }
    | null;
  return {
    apps: Array.isArray(body?.apps)
      ? (body.apps as AppCatalogItem[])
      : [],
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

function normalizeRating(raw: unknown): AppRatingSummary {
  const value = (raw ?? {}) as { average?: unknown; count?: unknown };
  const average = Number(value.average);
  const count = Number(value.count);
  return {
    average: Number.isFinite(average) ? average : 0,
    count: Number.isFinite(count) && count > 0 ? Math.floor(count) : 0,
  };
}

function normalizeReview(raw: unknown): AppReview | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Partial<AppReview>;
  const rating = Number(item.rating);
  if (!Number.isFinite(rating)) return null;
  return {
    ...(typeof item.id === "string" ? { id: item.id } : {}),
    ...(typeof item.appId === "string" ? { appId: item.appId } : {}),
    ...(typeof item.userName === "string" ? { userName: item.userName } : {}),
    ...(typeof item.displayName === "string"
      ? { displayName: item.displayName }
      : {}),
    rating,
    comment: typeof item.comment === "string" ? item.comment : "",
    createdAt: item.createdAt == null ? null : Number(item.createdAt) || null,
    updatedAt: item.updatedAt == null ? null : Number(item.updatedAt) || null,
    ...(item.mine === true ? { mine: true } : {}),
  };
}

function normalizeReviewsResponse(
  appId: string,
  raw: unknown,
): AppReviewsResponse {
  const body = (raw ?? {}) as Record<string, unknown>;
  const reviews = (Array.isArray(body.reviews) ? body.reviews : [])
    .map(normalizeReview)
    .filter((item): item is AppReview => Boolean(item));
  const myReview = normalizeReview(body.myReview);
  return {
    appId: typeof body.appId === "string" ? body.appId : appId,
    rating: normalizeRating(body.rating),
    reviews,
    myReview,
  };
}

export async function fetchAppReviews(
  appId: string,
): Promise<AppReviewsResponse> {
  const response = await fetch(
    `${base()}/api/apps/${encodeURIComponent(appId)}/reviews`,
    { headers: authHeaders() },
  );
  if (!response.ok) throw await readError(response);
  return normalizeReviewsResponse(appId, await response.json().catch(() => ({})));
}

export async function submitAppReview(
  appId: string,
  input: { rating: number; comment: string },
): Promise<AppReviewsResponse & { updated: boolean }> {
  const response = await fetch(
    `${base()}/api/apps/${encodeURIComponent(appId)}/reviews`,
    {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(input),
    },
  );
  if (!response.ok) throw await readError(response);
  const raw = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return {
    ...normalizeReviewsResponse(appId, raw),
    updated: raw.updated === true,
  };
}

export async function reportApp(
  appId: string,
  reason: string,
): Promise<{ report: AppReport; updated: boolean }> {
  const response = await fetch(
    `${base()}/api/apps/${encodeURIComponent(appId)}/reports`,
    {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ reason }),
    },
  );
  if (!response.ok) throw await readError(response);
  const body = (await response.json().catch(() => ({}))) as {
    report?: Partial<AppReport>;
    updated?: boolean;
  };
  if (!body.report?.id || typeof body.report.id !== "string")
    throw new AppClientError("invalid", "The server returned an invalid report.");
  return {
    report: {
      id: body.report.id,
      ...(typeof body.report.appId === "string"
        ? { appId: body.report.appId }
        : {}),
      ...(typeof body.report.userName === "string"
        ? { userName: body.report.userName }
        : {}),
      ...(typeof body.report.displayName === "string"
        ? { displayName: body.report.displayName }
        : {}),
      reason: typeof body.report.reason === "string" ? body.report.reason : "",
      ...(typeof body.report.status === "string"
        ? { status: body.report.status }
        : {}),
      createdAt:
        body.report.createdAt == null
          ? null
          : Number(body.report.createdAt) || null,
      updatedAt:
        body.report.updatedAt == null
          ? null
          : Number(body.report.updatedAt) || null,
    },
    updated: body.updated === true,
  };
}
