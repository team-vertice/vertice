import type { ChatAttachment } from "@/types/chat";

// Types that the server releases as media within the app.
export const IMAGEM = /^image\/(png|jpeg|gif|webp|avif|bmp)$/;
export const VIDEO = /^video\/(mp4|webm|ogg)$/;
export const AUDIO = /^audio\//;

// Old messages (or browsers that deliver application/octet-stream) already
// were recorded without a useful MIME. The file name is still enough to show a
// player. The extension doesn't let arbitrary content run: it's just the choice
// between the native <audio>/<video> elements and the download card.
const AUDIO_PELA_EXTENSAO = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|weba|webm)$/i;
const VIDEO_PELA_EXTENSAO = /\.(mp4|m4v|webm|ogv)$/i;

export function tipoDeMidia(anexo: ChatAttachment): "audio" | "video" | null {
  if (AUDIO.test(anexo.mime) || AUDIO_PELA_EXTENSAO.test(anexo.nome)) return "audio";
  if (VIDEO.test(anexo.mime) || VIDEO_PELA_EXTENSAO.test(anexo.nome)) return "video";
  return null;
}
