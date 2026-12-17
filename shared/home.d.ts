export type HomeMediaType = {
  kind: "image" | "video";
  mime: string;
};

export const MAX_HOME_IMAGE_BYTES: number;
export const MAX_HOME_VIDEO_BYTES: number;
export const HOME_IMAGE_MIME: Set<string>;
export const HOME_VIDEO_MIME: Set<string>;
export const HOME_MEDIA_BY_EXTENSION: Map<string, HomeMediaType>;

export function homeMediaKind(mime?: string): HomeMediaType | null;
export function homeMediaFromName(name?: string): HomeMediaType | null;
export function inferHomeMedia(input?: {
  mime?: string;
  name?: string;
}): HomeMediaType | null;
