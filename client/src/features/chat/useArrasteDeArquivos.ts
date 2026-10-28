// Drag-and-drop and paste files into chat. Used by drawer and room
// text, so that they both accept the same gesture.
import { useState, type ClipboardEvent, type DragEvent } from "react";
import { enviarArquivo } from "@/lib/chat/cliente";

const doisDigitos = (n: number) => String(n).padStart(2, "0");

/**
 * Print pasted (Print Screen, capture tool) arrives as "image.png",
 * without a real name: get one with the schedule, so as not to become a queue of
 * "image.png" the same in chat. File copied with its own name keeps its own.
 */
export function nomeDoColado(arquivo: File): string {
  if (arquivo.name && !/^image\.[a-z0-9]+$/i.test(arquivo.name)) return arquivo.name;
  const d = new Date();
  const quando = [
    d.getFullYear(),
    d.getMonth() + 1,
    d.getDate(),
    d.getHours(),
    d.getMinutes(),
    d.getSeconds(),
  ]
    .map(doisDigitos)
    .join("-");
  const extensao = arquivo.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
  return `print-${quando}.${extensao}`;
}

export function useArrasteDeArquivos() {
  const [arrastando, setArrastando] = useState(false);

  return {
    arrastando,
    props: {
      onDragOver(evento: DragEvent<HTMLElement>) {
        if (!evento.dataTransfer.types.includes("Files")) return;
        evento.preventDefault();
        setArrastando(true);
      },
      onDragLeave(evento: DragEvent<HTMLElement>) {
        if (!evento.currentTarget.contains(evento.relatedTarget as Node))
          setArrastando(false);
      },
      onDrop(evento: DragEvent<HTMLElement>) {
        evento.preventDefault();
        setArrastando(false);
        for (const arquivo of evento.dataTransfer.files)
          void enviarArquivo(arquivo, arquivo.name);
      },
      // Ctrl+V with image (or print) copied: goes as an attachment. Just text on
      // clipboard follows the normal path, to the message box.
      onPaste(evento: ClipboardEvent<HTMLElement>) {
        const arquivos = [...evento.clipboardData.files];
        if (!arquivos.length) return;
        evento.preventDefault();
        for (const arquivo of arquivos)
          void enviarArquivo(arquivo, nomeDoColado(arquivo));
      },
    },
  };
}
