/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
 * Server address when the front-end runs on another port (dev).
 */
  readonly VITE_SERVIDOR?: string;
  /**
 * Default build language, when the server does not inject VERTICE_IDIOMA.
 */
  readonly VITE_IDIOMA?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  /**
 * Default language of the instance, served at /config.js by the server.
 */
  __VERTICE_IDIOMA__?: string;
}

/**
 * Package version, injected by Vite in the build.
 */
declare const __VERSAO__: string;

/**
 * Oldest app version accepted by the server, injected by Vite.
 */
declare const __MIN_VERSION__: string;
