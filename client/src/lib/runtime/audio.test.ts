import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";
import type { Sala } from "@/types/signaling";

const capturarDispositivo = vi.hoisted(() => vi.fn());

vi.mock("@/lib/audio/microfone", () => ({
  capturarDispositivo,
  processar: vi.fn(() => ({ getTracks: () => [], getAudioTracks: () => [] })),
  encerrar: vi.fn(),
  nivelDoMicrofone: () => 0,
  aplicarPreferencias: vi.fn(),
  definirGanho: vi.fn(),
  definirSensibilidade: vi.fn(),
}));
vi.mock("@/lib/audio/grafo", () => ({
  definirSaida: vi.fn(async () => true),
  definirVolumeGeral: vi.fn(),
}));

const { criarAcoesDeAudio, estadoDoMicrofone } = await import("./audio");

const SALA: Sala = {
  code: "PATIO",
  name: "Pátio",
  description: "",
  icon: "⌁",
  tipo: "voz",
};

const FLUXO = { getTracks: () => [], getAudioTracks: () => [] };

function criar() {
  const eventos = { avisos: [] as string[], presenca: 0, sons: [] as string[], tracks: 0 };
  const acoes = criarAcoesDeAudio({
    avisar: (mensagem) => eventos.avisos.push(mensagem),
    anunciarPresenca: () => {
      eventos.presenca += 1;
    },
    som: (evento) => eventos.sons.push(evento),
    aplicarVolumesDe: () => {},
    atualizarTracks: async () => {
      eventos.tracks += 1;
    },
  });
  return { acoes, eventos };
}

describe("microfone nas chamadas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    estadoDoMicrofone.bruto = null;
    estadoDoMicrofone.processado = null;
    capturarDispositivo.mockResolvedValue({ fluxo: FLUXO });
    useAudio.setState({ mudo: false, surdo: false, microfoneAntesDaSurdez: true });
    useChamada.setState({ sala: null });
  });

  it("o padrão é desmutado — a chamada não nasce muda", () => {
    expect(useAudio.getInitialState().mudo).toBe(false);
  });

  it("entrar desmutado abre a captura: nada de 'desmutado' e sem áudio", async () => {
    useChamada.setState({ sala: SALA });
    const { acoes, eventos } = criar();
    await acoes.aplicarMicrofoneNaSala();

    expect(capturarDispositivo).toHaveBeenCalledTimes(1);
    expect(eventos.tracks).toBe(1);
    expect(eventos.presenca).toBe(1);
    expect(useAudio.getState().mudo).toBe(false);
  });

  it("entrar mutado não abre o microfone", async () => {
    useChamada.setState({ sala: SALA });
    useAudio.setState({ mudo: true });
    const { acoes, eventos } = criar();
    await acoes.aplicarMicrofoneNaSala();

    expect(capturarDispositivo).not.toHaveBeenCalled();
    expect(eventos.presenca).toBe(0);
  });

  it("sem permissão, a sala avisa e fica mutado (sem prometer áudio que não existe)", async () => {
    useChamada.setState({ sala: SALA });
    capturarDispositivo.mockRejectedValue(new Error("negado"));
    const { acoes, eventos } = criar();
    await acoes.aplicarMicrofoneNaSala();

    expect(useAudio.getState().mudo).toBe(true);
    expect(eventos.avisos[0]).toMatch(/microfone/i);
    expect(eventos.presenca).toBe(1);
  });

  it("fora da chamada o botão é só a preferência: não segura o microfone", async () => {
    useAudio.setState({ mudo: true });
    const { acoes, eventos } = criar();
    await acoes.alternarMicrofone();

    expect(useAudio.getState().mudo).toBe(false);
    expect(capturarDispositivo).not.toHaveBeenCalled();
    expect(eventos.presenca).toBe(1);
  });

  it("dentro da chamada, desmutar abre o microfone de verdade", async () => {
    useChamada.setState({ sala: SALA });
    useAudio.setState({ mudo: true });
    const { acoes, eventos } = criar();
    await acoes.alternarMicrofone();

    expect(capturarDispositivo).toHaveBeenCalledTimes(1);
    expect(useAudio.getState().mudo).toBe(false);
    expect(eventos.tracks).toBe(1);
    expect(eventos.sons).toContain("microfone");
  });

  it("mutar fecha a captura e mantém a preferência para a próxima chamada", async () => {
    useChamada.setState({ sala: SALA });
    const { acoes } = criar();
    await acoes.aplicarMicrofoneNaSala();
    await acoes.alternarMicrofone();

    expect(useAudio.getState().mudo).toBe(true);
    expect(estadoDoMicrofone.processado).toBeNull();
  });
});
