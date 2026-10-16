import type { AnexoDoChat } from "@/types/chat";

// Tipos que o servidor libera como mídia dentro do app.
export const IMAGEM = /^image\/(png|jpeg|gif|webp|avif|bmp)$/;
export const VIDEO = /^video\/(mp4|webm|ogg)$/;
export const AUDIO = /^audio\//;

// Mensagens antigas (ou navegadores que entregam application/octet-stream) já
// foram gravadas sem MIME útil. O nome do arquivo ainda basta para mostrar um
// player. A extensão não deixa conteúdo arbitrário executar: é só a escolha
// entre os elementos nativos <audio>/<video> e o cartão de download.
const AUDIO_PELA_EXTENSAO = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|weba|webm)$/i;
const VIDEO_PELA_EXTENSAO = /\.(mp4|m4v|webm|ogv)$/i;

export function tipoDeMidia(anexo: AnexoDoChat): "audio" | "video" | null {
  if (AUDIO.test(anexo.mime) || AUDIO_PELA_EXTENSAO.test(anexo.nome)) return "audio";
  if (VIDEO.test(anexo.mime) || VIDEO_PELA_EXTENSAO.test(anexo.nome)) return "video";
  return null;
}
