import {
  AUDIO_MIME,
  IMAGE_MIME,
  MAX_GIF_BYTES,
  MAX_IMAGE_BYTES,
  MAX_SOUND_BYTES,
} from "@shared/theme";

/** The editor and the server must agree on which file is a GIF for the limit. */
export function isGif(file: File): boolean {
  return file.type === "image/gif" || /\.gif$/i.test(file.name);
}

export function validateImage(file: File): string | null {
  if (
    !IMAGE_MIME.has(file.type) &&
    !/\.(png|jpe?g|webp|avif|gif)$/i.test(file.name)
  )
    return "invalid";
  if (file.size > (isGif(file) ? MAX_GIF_BYTES : MAX_IMAGE_BYTES))
    return "too-large";
  return null;
}

export function validateSound(file: File): string | null {
  if (
    !AUDIO_MIME.has(file.type) &&
    !/\.(mp3|ogg|wav|webm|m4a)$/i.test(file.name)
  )
    return "invalid";
  if (file.size > MAX_SOUND_BYTES) return "too-large";
  return null;
}
