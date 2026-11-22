import { useEffect, useState } from "react";
import { App } from "@/app/App";
import { ServerSetup } from "@/features/setup/ServerSetup";
import { appNativoAndroid } from "@/lib/native/background";
import { servidorSalvo } from "@/lib/server-url";

type Estado = "checando" | "app" | "servidor";

/**
 * The Android shell loads the bundled client from https://localhost. On the
 * first launch there is no server yet, so ask before any signaling starts.
 * A build loaded directly from a remote server (CAPACITOR_SERVER_URL) already
 * knows its origin and goes straight to the app.
 */
export function Boot() {
  const [estado, setEstado] = useState<Estado>("checando");

  useEffect(() => {
    let ativo = true;
    const decidir = () => {
      if (!ativo) return;
      const local = location.hostname === "localhost";
      setEstado(
        appNativoAndroid() && local && !servidorSalvo() ? "servidor" : "app",
      );
    };
    // Capacitor can finish injecting the bridge shortly after the first paint.
    const id = window.setTimeout(decidir, 120);
    return () => {
      ativo = false;
      window.clearTimeout(id);
    };
  }, []);

  if (estado === "checando") {
    return <div className="boot-splash" aria-hidden="true" />;
  }
  if (estado === "servidor") return <ServerSetup />;
  return <App />;
}
