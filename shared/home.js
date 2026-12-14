// Limits and media types for the server home screen editor. The client does
// not upload here; the admin panel and the server share these values so an
// upload accepted by the panel is never rejected by the API.
export const MAX_HOME_IMAGE_BYTES = 30 * 1024 * 1024;
export const MAX_HOME_VIDEO_BYTES = 100 * 1024 * 1024;

export const HOME_IMAGE_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/avif",
  "image/gif",
  "image/bmp",
  "image/x-ms-bmp",
]);

export const HOME_VIDEO_MIME = new Set([
  "video/mp4",
  "video/x-m4v",
  "video/webm",
  "video/ogg",
  "video/quicktime",
  "video/x-matroska",
  "video/x-msvideo",
  "video/mpeg",
  "video/3gpp",
]);

// Browsers usually send the MIME, but on some Linux desktops (and for less
// common extensions) `File.type` comes empty. The file name is the fallback.
export const HOME_MEDIA_BY_EXTENSION = new Map([
  [".png", { kind: "image", mime: "image/png" }],
  [".jpg", { kind: "image", mime: "image/jpeg" }],
  [".jpeg", { kind: "image", mime: "image/jpeg" }],
  [".jpe", { kind: "image", mime: "image/jpeg" }],
  [".webp", { kind: "image", mime: "image/webp" }],
  [".avif", { kind: "image", mime: "image/avif" }],
  [".gif", { kind: "image", mime: "image/gif" }],
  [".bmp", { kind: "image", mime: "image/bmp" }],
  [".mp4", { kind: "video", mime: "video/mp4" }],
  [".m4v", { kind: "video", mime: "video/mp4" }],
  [".webm", { kind: "video", mime: "video/webm" }],
  [".ogv", { kind: "video", mime: "video/ogg" }],
  [".ogg", { kind: "video", mime: "video/ogg" }],
  [".mov", { kind: "video", mime: "video/quicktime" }],
  [".mkv", { kind: "video", mime: "video/x-matroska" }],
  [".avi", { kind: "video", mime: "video/x-msvideo" }],
  [".mpeg", { kind: "video", mime: "video/mpeg" }],
  [".mpg", { kind: "video", mime: "video/mpeg" }],
  [".3gp", { kind: "video", mime: "video/3gpp" }],
]);

export function homeMediaKind(mime) {
  const clean = String(mime ?? "").split(";")[0].trim().toLowerCase();
  if (HOME_IMAGE_MIME.has(clean)) return { kind: "image", mime: clean };
  if (HOME_VIDEO_MIME.has(clean)) return { kind: "video", mime: clean };
  return null;
}

export function homeMediaFromName(name) {
  const match = /(\.[a-z0-9]+)$/i.exec(String(name ?? "").trim());
  if (!match) return null;
  return HOME_MEDIA_BY_EXTENSION.get(match[1].toLowerCase()) ?? null;
}

/**
 * Resolves the media kind from the MIME the client sent, falling back to the
 * original file name. Returns `{ kind, mime }` or `null` when unsupported.
 */
export function inferHomeMedia({ mime, name } = {}) {
  return homeMediaKind(mime) ?? homeMediaFromName(name);
}
