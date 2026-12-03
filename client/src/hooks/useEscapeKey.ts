import { useEffect } from "react";

/**
 * Closes a dialog, drawer or floating panel with Escape while it is active.
 * The listener exists only while `active` is true and always calls the latest
 * `onClose` passed by the caller.
 */
export function useEscapeKey(active: boolean, onClose: () => void): void {
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [active, onClose]);
}
