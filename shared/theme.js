// Theme upload limits and media types shared by the browser client, the
// Electron main process and the server. They must be the same everywhere:
// an upload accepted by the editor cannot be rejected by the server, and a
// GIF limit cannot drift between the two.
export const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
export const MAX_GIF_BYTES = 30 * 1024 * 1024;
export const MAX_SOUND_BYTES = 2 * 1024 * 1024;

export const IMAGE_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/avif",
  "image/gif",
]);

export const AUDIO_MIME = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
  "audio/mp4",
]);
