import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSaidaEscolhida } from "./useSaidaEscolhida";

const grafo = vi.hoisted(() => ({
  conectarMidiaDoChat: vi.fn<(elemento: HTMLMediaElement) => () => void>(() => () => {}),
}));
vi.mock("@/lib/audio/grafo", () => grafo);

function Player() {
  const ref = { current: null as HTMLMediaElement | null };
  useSaidaEscolhida(ref);
  return <audio ref={(elemento) => { ref.current = elemento; }} />;
}

describe("saída da mídia do chat", () => {
  afterEach(() => vi.clearAllMocks());

  it("entra no grafo principal, a mesma saída das vozes da chamada", () => {
    render(<Player />);
    expect(grafo.conectarMidiaDoChat).toHaveBeenCalledTimes(1);
    const elemento = grafo.conectarMidiaDoChat.mock.calls[0]![0];
    expect(elemento).toBeInstanceOf(HTMLAudioElement);
    // The MediaElementAudioSourceNode already redirects the sound to the graph: mute
    // the element here would also mute the font and make the player silent.
    expect(elemento.muted).toBe(false);
  });
});
