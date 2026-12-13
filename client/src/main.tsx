import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
// Before the App: the global CSS must enter the bundle before the CSS of the
// components, for component adjustments to overcome what is base.
import "@/styles/base.css";
import "@/styles/scrollbars.css";
import { ready } from "@/i18n";
import { Boot } from "@/app/Boot";
import { ErrorBoundary } from "@/app/ErrorBoundary";
import { refreshBrandSeason } from "@/stores/theme";
import { expor } from "@/testing/exposure";

// Errors that escape React still need to reach logs/pagina.log (the main
// process forwards console.error), instead of leaving a silent black window.
window.addEventListener("error", (evento) => {
  console.error(
    `[vertice] window error: ${evento.message}\n${
      evento.error?.stack ?? ""
    }`,
  );
});
window.addEventListener("unhandledrejection", (evento) => {
  const motivo = evento.reason as { stack?: string } | undefined;
  console.error(
    `[vertice] unhandled rejection: ${motivo?.stack ?? String(evento.reason)}`,
  );
});

const testing = new URLSearchParams(location.search).has("teste");

// The previous central-link flow stored the official refresh token on the
// community origin. The new flow never does; remove the legacy value so it
// does not linger after an upgrade.
try {
  localStorage.removeItem("vertice-central-session");
} catch {
  /* storage unavailable */
}

// The harness reads the DOM, so the surface is published only after React's first
// commit. Publishing at module load raced the first render and made UI scripts
// click elements that did not exist yet.
function TestSurface() {
  useEffect(() => {
    expor();
  }, []);
  return null;
}

const raiz = document.getElementById("raiz");
if (!raiz) throw new Error("element #raiz not found");

void ready()
  .catch(() => undefined)
  .finally(() => {
    createRoot(raiz).render(
      <StrictMode>
        <ErrorBoundary>
          <Boot />
          {testing && <TestSurface />}
        </ErrorBoundary>
      </StrictMode>,
    );
    // Boot removes the static splash after the first real screen commits, so
    // the spinner never disappears into an empty canvas. This is only the
    // safety net for a render that never mounts.
    window.setTimeout(() => {
      document.getElementById("boot-splash")?.remove();
    }, 10000);
    // A tab left open across Dec 1/Jan 1 must switch the native icons too.
    window.setInterval(() => refreshBrandSeason(), 60_000);
  });
