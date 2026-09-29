import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@/app/App";
import { expor } from "@/testing/exposicao";
import "@/styles/base.css";
import "@/styles/componentes.css";

// O harness de ponta a ponta abre a página com ?teste=1 e observa o estado
// interno por ali; em uso normal nada disso é publicado no window. A montagem é
// síncrona de propósito: o roteiro roda no evento de carga, logo depois daqui.
if (new URLSearchParams(location.search).has("teste")) expor();

const raiz = document.getElementById("raiz");
if (!raiz) throw new Error("elemento #raiz não encontrado");

createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
