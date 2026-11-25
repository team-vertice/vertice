import { useEffect, useState } from "react";

/**
 * Tells whether the app window has focus. It serves to hold work that only
 * interests whoever is looking — decoding video, for example.
 */
export function useWindowFocus(): boolean {
  const [focused, setFocused] = useState(() =>
    typeof document === "undefined" ? true : document.hasFocus(),
  );

  useEffect(() => {
    const gained = () => setFocused(true);
    const lost = () => setFocused(false);
    // visibilitychange covers the minimized window, which doesn't trigger blur at all
    // operating systems.
    const visibilityChanged = () =>
      setFocused(!document.hidden && document.hasFocus());

    window.addEventListener("focus", gained);
    window.addEventListener("blur", lost);
    document.addEventListener("visibilitychange", visibilityChanged);
    return () => {
      window.removeEventListener("focus", gained);
      window.removeEventListener("blur", lost);
      document.removeEventListener("visibilitychange", visibilityChanged);
    };
  }, []);

  return focused;
}
