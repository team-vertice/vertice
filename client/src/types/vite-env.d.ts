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
  /**
 * Build-time fallback for central account and official themes URLs.
 */
  readonly VITE_OFFICIAL_PROVIDER_URL?: string;
  /**
 * Advanced build-time overrides for a custom central account provider.
 */
  readonly VITE_CENTRAL_URL?: string;
  /**
 * Advanced build-time override for a custom official themes catalog.
 */
  readonly VITE_OFFICIAL_THEMES_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  /**
 * Default language of the instance, served at /config.js by the server.
 */
  __VERTICE_IDIOMA__?: string;
  /**
 * Runtime central account provider URL, served at /config.js.
 */
  __VERTICE_CENTRAL_URL__?: string;
  /**
 * Runtime official themes catalog URL, served at /config.js.
 */
  __VERTICE_OFFICIAL_THEMES_URL__?: string;
}

/**
 * Package version, injected by Vite in the build.
 */
declare const __VERSAO__: string;

/**
 * Oldest app version accepted by the server, injected by Vite.
 */
declare const __MIN_VERSION__: string;
