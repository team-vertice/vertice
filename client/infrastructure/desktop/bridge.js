// Ponto único de integração com o preload do Electron.
export function getDesktopBridge() {
  return window.vertice?.desktop ? window.vertice : null;
}

globalThis.getDesktopBridge = getDesktopBridge;
