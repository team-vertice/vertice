/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Endereço do servidor quando o front-end roda em outra porta (dev). */
  readonly VITE_SERVIDOR?: string;
  /** Idioma padrão da build, quando o servidor não injeta VERTICE_IDIOMA. */
  readonly VITE_IDIOMA?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  /** Idioma padrão da instância, servido em /config.js pelo servidor. */
  __VERTICE_IDIOMA__?: string;
}

/** Versão do pacote, injetada pelo Vite na build. */
declare const __VERSAO__: string;
