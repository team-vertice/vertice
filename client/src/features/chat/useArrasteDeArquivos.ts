// Arrastar-e-soltar e colar arquivos no chat. Usado pela gaveta e pela sala de
// texto, para as duas aceitarem o mesmo gesto.
import { useState, type ClipboardEvent, type DragEvent } from "react";
import { enviarArquivo } from "@/lib/chat/cliente";

const doisDigitos = (n: number) => String(n).padStart(2, "0");

/**
 * Print colado (Print Screen, ferramenta de captura) chega como "image.png",
 * sem nome de verdade: ganha um com o horário, para não virar uma fila de
 * "image.png" iguais no chat. Arquivo copiado com nome próprio mantém o dele.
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
      // Ctrl+V com imagem (ou print) copiada: vai como anexo. Só texto na
      // área de transferência segue o caminho normal, para a caixa de mensagem.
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
