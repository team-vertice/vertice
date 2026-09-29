import { useEffect, useState } from "react";

/**
 * Diz se a janela do app está em foco. Serve para segurar trabalho que só
 * interessa a quem está olhando — decodificar vídeo, por exemplo.
 */
export function useJanelaEmFoco(): boolean {
  const [emFoco, setEmFoco] = useState(() =>
    typeof document === "undefined" ? true : document.hasFocus(),
  );

  useEffect(() => {
    const ganhou = () => setEmFoco(true);
    const perdeu = () => setEmFoco(false);
    // visibilitychange cobre a janela minimizada, que não dispara blur em todos
    // os sistemas.
    const mudouVisibilidade = () =>
      setEmFoco(!document.hidden && document.hasFocus());

    window.addEventListener("focus", ganhou);
    window.addEventListener("blur", perdeu);
    document.addEventListener("visibilitychange", mudouVisibilidade);
    return () => {
      window.removeEventListener("focus", ganhou);
      window.removeEventListener("blur", perdeu);
      document.removeEventListener("visibilitychange", mudouVisibilidade);
    };
  }, []);

  return emFoco;
}
