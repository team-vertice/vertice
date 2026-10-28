import { useEffect, useState } from "react";

/**
 * Tells whether the app window has focus. It serves to hold work that only
 * interests whoever is looking — decoding video, for example.
 */
export function useJanelaEmFoco(): boolean {
  const [emFoco, setEmFoco] = useState(() =>
    typeof document === "undefined" ? true : document.hasFocus(),
  );

  useEffect(() => {
    const ganhou = () => setEmFoco(true);
    const perdeu = () => setEmFoco(false);
    // visibilitychange covers the minimized window, which doesn't trigger blur at all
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
