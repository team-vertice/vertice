// Authenticated home screen writes for the in-place editor. The public read
// path is in the store; only administrators reach these functions.
import { inferHomeMedia } from "@shared/home.js";
import { signalingChannel } from "@/lib/runtime";
import { serverHttpAddress } from "@/lib/signaling/client";
import {
  normalizeHomeContent,
  type HomeContent,
  type HomeHero,
  type HomeMedia,
  type HomeTopic,
} from "@/stores/home";

export class HomeEditError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

function base(): string {
  return serverHttpAddress().replace(/\/$/, "");
}

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const token = signalingChannel().token;
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

async function readError(response: Response): Promise<HomeEditError> {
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
          ? "conflict"
          : response.status === 413
            ? "too-large"
            : "invalid";
  return new HomeEditError(
    body.codigo ?? fallback,
    body.erro ?? `HTTP ${response.status}`,
  );
}

export async function saveHomeContent(input: {
  revision: number;
  hero: HomeHero;
  topics: HomeTopic[];
}): Promise<HomeContent> {
  const response = await fetch(`${base()}/api/home`, {
    method: "PUT",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify(input),
  });
  if (!response.ok) throw await readError(response);
  const content = normalizeHomeContent(await response.json());
  if (!content)
    throw new HomeEditError("invalid", "The server returned invalid content.");
  return content;
}

export function homeMediaTypeForFile(
  file: File,
): { kind: "image" | "video"; mime: string } | null {
  return inferHomeMedia({ mime: file.type, name: file.name });
}

export async function uploadHomeMedia(file: File): Promise<HomeMedia> {
  const media = homeMediaTypeForFile(file);
  if (!media)
    throw new HomeEditError("invalid", "Unsupported media type.");
  const response = await fetch(
    `${base()}/api/home/asset?name=${encodeURIComponent(file.name)}`,
    {
      method: "POST",
      headers: headers({ "Content-Type": media.mime }),
      body: file,
    },
  );
  if (!response.ok) throw await readError(response);
  const body = (await response.json()) as {
    asset?: { id?: string; kind?: "image" | "video"; mime?: string };
  };
  const asset = body.asset;
  if (!asset?.id || !asset.kind)
    throw new HomeEditError("invalid", "The server did not return the file.");
  return {
    id: asset.id,
    kind: asset.kind,
    mime: asset.mime ?? media.mime,
    url: `${base()}/home/assets/${encodeURIComponent(asset.id)}`,
  };
}

export function homeMediaSrc(media: HomeMedia): string {
  return media.url || `${base()}/home/assets/${encodeURIComponent(media.id)}`;
}
