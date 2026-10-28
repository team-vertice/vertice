import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Before the App: the global CSS must enter the bundle before the CSS of the
// components, for component adjustments to overcome what is base.
import "@/styles/base.css";
import "@/styles/scrollbars.css";
import "@/i18n";
import { App } from "@/app/App";
import { expor } from "@/testing/exposicao";

// End-to-end harness opens the page with ?test=1 and observes the state
// internal there; in normal use none of this is published in the window. The assembly is
// synchronous on purpose: the script runs in the load event, right after here.
if (new URLSearchParams(location.search).has("teste")) expor();

const raiz = document.getElementById("raiz");
if (!raiz) throw new Error("elemento #raiz não encontrado");

createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
