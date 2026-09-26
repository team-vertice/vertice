// Configuração de transporte do servidor de sinalização.
export function signalingUrl() {
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  return `${protocol}://${location.host}`;
}

globalThis.signalingUrl = signalingUrl;
