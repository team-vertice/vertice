import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Before the App: the global CSS must enter the bundle before the CSS of the
// components, for component adjustments to overcome what is base.
import "@/styles/base.css";
import "@/styles/scrollbars.css";
import "@/i18n";
import { Boot } from "@/app/Boot";
import { ErrorBoundary } from "@/app/ErrorBoundary";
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

// End-to-end harness opens the page with ?test=1 and observes the state
// internal there; in normal use none of this is published in the window. The assembly is
// synchronous on purpose: the script runs in the load event, right after here.
if (new URLSearchParams(location.search).has("teste")) expor();

const raiz = document.getElementById("raiz");
if (!raiz) throw new Error("element #raiz not found");

createRoot(raiz).render(
  <StrictMode>
    <ErrorBoundary>
      <Boot />
    </ErrorBoundary>
  </StrictMode>,
);
