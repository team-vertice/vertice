import { STORAGE } from "@/config";

/**
 * Normalizes what the person typed into an http(s) origin: adds the scheme
 * when it is missing, removes the trailing slash and refuses anything that is
 * not an HTTP server.
 */
export function normalizarUrlDoServidor(bruto: string): string | null {
  const texto = bruto.trim();
  if (!texto) return null;
  const comEsquema = /^[a-z][a-z0-9+.-]*:\/\//i.test(texto)
    ? texto
    : `https://${texto}`;
  try {
    const url = new URL(comEsquema);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function servidorSalvo(): string | null {
  try {
    return localStorage.getItem(STORAGE.servidor);
  } catch {
    return null;
  }
}

export function servidorPadrao(): string {
  return import.meta.env.VITE_SERVIDOR ?? "";
}

export function salvarServidor(endereco: string): void {
  try {
    localStorage.setItem(STORAGE.servidor, endereco);
    // A session belongs to the server that issued it.
    localStorage.removeItem(STORAGE.sessao);
  } catch {
    // Private mode: the app still works for this launch, it just forgets later.
  }
}

export function esquecerServidor(): void {
  try {
    localStorage.removeItem(STORAGE.servidor);
    localStorage.removeItem(STORAGE.sessao);
  } catch {
    // Nothing to forget.
  }
}

export type ResultadoDoTeste = "ok" | "invalido" | "tempo";

/**
 * The first message of a Vértice server is the "vertice" handshake. It is the
 * same proof the signaling client uses, so a random web server is rejected.
 */
export function verificarServidorVertice(
  endereco: string,
  tempoLimiteMs = 8000,
): Promise<ResultadoDoTeste> {
  if (typeof WebSocket === "undefined") return Promise.resolve("invalido");
  return new Promise((resolve) => {
    let socket: WebSocket;
    let finalizado = false;
    const concluir = (resultado: ResultadoDoTeste) => {
      if (finalizado) return;
      finalizado = true;
      clearTimeout(prazo);
      try {
        socket?.close();
      } catch {
        // already closed
      }
      resolve(resultado);
    };
    const prazo = setTimeout(() => concluir("tempo"), tempoLimiteMs);
    try {
      socket = new WebSocket(endereco.replace(/^http/, "ws"));
    } catch {
      concluir("invalido");
      return;
    }
    socket.onmessage = (event) => {
      try {
        const mensagem = JSON.parse(String(event.data)) as { type?: string };
        if (mensagem.type === "vertice") concluir("ok");
      } catch {
        // Not the handshake; wait for the next message.
      }
    };
    socket.onerror = () => concluir("invalido");
    socket.onclose = () => concluir("invalido");
  });
}
