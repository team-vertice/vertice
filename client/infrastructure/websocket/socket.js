// Abstração mínima do WebSocket para o restante da aplicação.
export function createSocket(url) {
  return new WebSocket(url);
}

globalThis.createSocket = createSocket;
