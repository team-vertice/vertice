import { useEffect, useState } from "react";
import { App } from "@/app/App";
import { ServerSetup } from "@/features/setup/ServerSetup";
import { isAndroidNativeApp } from "@/lib/native/background";
import { savedServer } from "@/lib/server-url";

type BootState = "checking" | "app" | "setup";

/**
 * The Android shell loads the bundled client from https://localhost. On the
 * first launch there is no server yet, so ask before any signaling starts.
 * A build loaded directly from a remote server (CAPACITOR_SERVER_URL) already
 * knows its origin and goes straight to the app.
 */
export function Boot() {
  const [state, setState] = useState<BootState>("checking");

  useEffect(() => {
    let active = true;
    const decide = () => {
      if (!active) return;
      const local = location.hostname === "localhost";
      setState(
        isAndroidNativeApp() && local && !savedServer() ? "setup" : "app",
      );
    };
    // Only the Android shell needs the grace period for the Capacitor bridge.
    // The desktop/browser content is served over http, so it can decide now.
    if (location.protocol !== "https:" || location.hostname !== "localhost") {
      decide();
      return () => {
        active = false;
      };
    }
    const id = window.setTimeout(decide, 120);
    return () => {
      active = false;
      window.clearTimeout(id);
    };
  }, []);

  useEffect(() => {
    // The static splash in index.html owns the spinner until the app (or the
    // Android setup screen) has committed. Removing it before the first render
    // left a spinnerless dark frame behind, which read as a flicker.
    if (state === "checking") return;
    document.getElementById("boot-splash")?.remove();
  }, [state]);

  if (state === "checking") {
    return (
      <div className="boot-splash" role="status" aria-label="Carregando…">
        <div className="boot-splash__brand">
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <circle
              cx="16"
              cy="16"
              r="13"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
            />
            <g fill="currentColor" transform="rotate(-12 16 16)">
              <rect x="10.5" y="12" width="2.6" height="8" rx="1.3" />
              <rect x="14.7" y="9" width="2.6" height="14" rx="1.3" />
              <rect x="18.9" y="13" width="2.6" height="6" rx="1.3" />
            </g>
          </svg>
          <span>Vértice</span>
        </div>
        <span className="boot-splash__spinner" aria-hidden="true" />
      </div>
    );
  }
  if (state === "setup") return <ServerSetup />;
  return <App />;
}
