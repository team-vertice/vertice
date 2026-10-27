import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Antes do App: o CSS global precisa entrar no bundle antes do CSS dos
// componentes, para os ajustes de componente vencerem o que é base.
import "@/styles/base.css";
import "@/styles/scrollbars.css";
import "@/i18n";
import { App } from "@/app/App";
import { expor } from "@/testing/exposicao";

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
