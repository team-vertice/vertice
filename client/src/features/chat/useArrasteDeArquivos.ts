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
export function nomeDoColado(file: File): string {
  if (file.name && !/^image\.[a-z0-9]+$/i.test(file.name)) return file.name;
  const d = new Date();
  const when = [
    d.getFullYear(),
    d.getMonth() + 1,
    d.getDate(),
    d.getHours(),
    d.getMinutes(),
    d.getSeconds(),
  ]
    .map(doisDigitos)
    .join("-");
  const extensao = file.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
  return `print-${when}.${extensao}`;
}

export function useArrasteDeArquivos() {
  const [arrastando, setArrastando] = useState(false);

  return {
    arrastando,
    props: {
      onDragOver(event: DragEvent<HTMLElement>) {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setArrastando(true);
      },
      onDragLeave(event: DragEvent<HTMLElement>) {
        if (!event.currentTarget.contains(event.relatedTarget as Node))
          setArrastando(false);
      },
      onDrop(event: DragEvent<HTMLElement>) {
        event.preventDefault();
        setArrastando(false);
        for (const file of event.dataTransfer.files)
          void enviarArquivo(file, file.name);
      },
      // Ctrl+V with image (or print) copied: goes as an attachment. Just text on
      // clipboard follows the normal path, to the message box.
      onPaste(event: ClipboardEvent<HTMLElement>) {
        const files = [...event.clipboardData.files];
        if (!files.length) return;
        event.preventDefault();
        for (const file of files)
          void enviarArquivo(file, nomeDoColado(file));
      },
    },
  };
}
