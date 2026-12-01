// Drag-and-drop and paste files into chat. Used by drawer and room
// text, so that they both accept the same gesture.
import { useState, type ClipboardEvent, type DragEvent } from "react";
import { uploadFile } from "@/lib/chat/client";

const twoDigits = (n: number) => String(n).padStart(2, "0");

/**
 * Pasted screenshot (Print Screen, capture tool) arrives as "image.png",
 * without a real name: get one with the timestamp, so as not to become a queue of
 * identical "image.png" in chat. A file copied with its own name keeps its own.
 */
export function pastedFileName(file: File): string {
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
    .map(twoDigits)
    .join("-");
  const extension = file.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
  return `print-${when}.${extension}`;
}

export function useFileDrag() {
  const [dragging, setDragging] = useState(false);

  return {
    dragging,
    handlers: {
      onDragOver(event: DragEvent<HTMLElement>) {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      },
      onDragLeave(event: DragEvent<HTMLElement>) {
        if (!event.currentTarget.contains(event.relatedTarget as Node))
          setDragging(false);
      },
      onDrop(event: DragEvent<HTMLElement>) {
        event.preventDefault();
        setDragging(false);
        for (const file of event.dataTransfer.files)
          void uploadFile(file, file.name);
      },
      // Ctrl+V with image (or print) copied: goes as an attachment. Just text on
      // clipboard follows the normal path, to the message box.
      onPaste(event: ClipboardEvent<HTMLElement>) {
        const files = [...event.clipboardData.files];
        if (!files.length) return;
        event.preventDefault();
        for (const file of files)
          void uploadFile(file, pastedFileName(file));
      },
    },
  };
}
