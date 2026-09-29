/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Endereço do servidor quando o front-end roda em outra porta (dev). */
  readonly VITE_SERVIDOR?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Versão do pacote, injetada pelo Vite na build. */
declare const __VERSAO__: string;
