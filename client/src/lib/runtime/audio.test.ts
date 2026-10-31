import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";
import type { Room } from "@/types/signaling-internal";

const capturarDispositivo = vi.hoisted(() => vi.fn());

vi.mock("@/lib/audio/microphone", () => ({
  capturarDispositivo,
  processMicrophone: vi.fn(() => ({ getTracks: () => [], getAudioTracks: () => [] })),
  closeMicrophone: vi.fn(),
  microphoneLevel: () => 0,
  aplicarPreferencias: vi.fn(),
  setGain: vi.fn(),
  setSensitivity: vi.fn(),
}));
vi.mock("@/lib/audio/graph", () => ({
  definirSaida: vi.fn(async () => true),
  setMasterVolume: vi.fn(),
  getContext: vi.fn(() => null),
}));

const { createAudioActions, estadoDoMicrofone } = await import("./audio");

const ROOM: Room = {
  code: "PATIO",
  name: "Pátio",
  description: "",
  icon: "⌁",
  tipo: "voz",
};

const FLUXO = { getTracks: () => [], getAudioTracks: () => [] };

function create() {
  const events = { avisos: [] as string[], presenca: 0, sons: [] as string[], tracks: 0 };
  const acoes = createAudioActions({
    avisar: (message) => events.avisos.push(message),
    anunciarPresenca: () => {
      events.presenca += 1;
    },
    som: (event) => events.sons.push(event),
    aplicarVolumesDe: () => {},
    atualizarTracks: async () => {
      events.tracks += 1;
    },
  });
  return { acoes, eventos: events };
}

describe("microfone nas chamadas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    estadoDoMicrofone.bruto = null;
    estadoDoMicrofone.processado = null;
    capturarDispositivo.mockResolvedValue({ fluxo: FLUXO });
    useAudio.setState({ mudo: false, surdo: false, microfoneAntesDaSurdez: true });
    useCall.setState({ sala: null });
  });

  it("the default is unmuted — the call is not muted", () => {
    expect(useAudio.getInitialState().mudo).toBe(false);
  });

  it("entering unmuted opens the capture: no 'unmuted' and no audio", async () => {
    useCall.setState({ sala: ROOM });
    const { acoes, eventos } = create();
    await acoes.aplicarMicrofoneNaSala();

    expect(capturarDispositivo).toHaveBeenCalledTimes(1);
    expect(eventos.tracks).toBe(1);
    expect(eventos.presenca).toBe(1);
    expect(useAudio.getState().mudo).toBe(false);
  });

  it("entering muted does not open the microphone", async () => {
    useCall.setState({ sala: ROOM });
    useAudio.setState({ mudo: true });
    const { acoes, eventos } = create();
    await acoes.aplicarMicrofoneNaSala();

    expect(capturarDispositivo).not.toHaveBeenCalled();
    expect(eventos.presenca).toBe(0);
  });

  it("without permission, the room warns and is muted (without promising audio that doesn't exist)", async () => {
    useCall.setState({ sala: ROOM });
    capturarDispositivo.mockRejectedValue(new Error("negado"));
    const { acoes, eventos } = create();
    await acoes.aplicarMicrofoneNaSala();

    expect(useAudio.getState().mudo).toBe(true);
    expect(eventos.avisos[0]).toMatch(/microfone/i);
    expect(eventos.presenca).toBe(1);
  });

  it("outside of the call, the button is just the preference: don't hold the microphone", async () => {
    useAudio.setState({ mudo: true });
    const { acoes, eventos } = create();
    await acoes.alternarMicrofone();

    expect(useAudio.getState().mudo).toBe(false);
    expect(capturarDispositivo).not.toHaveBeenCalled();
    expect(eventos.presenca).toBe(1);
  });

  it("dentro da chamada, desmutar abre o microfone de verdade", async () => {
    useCall.setState({ sala: ROOM });
    useAudio.setState({ mudo: true });
    const { acoes, eventos } = create();
    await acoes.alternarMicrofone();

    expect(capturarDispositivo).toHaveBeenCalledTimes(1);
    expect(useAudio.getState().mudo).toBe(false);
    expect(eventos.tracks).toBe(1);
    expect(eventos.sons).toContain("microfone");
  });

  it("muting closes the capture and maintains the preference for the next call", async () => {
    useCall.setState({ sala: ROOM });
    const { acoes } = create();
    await acoes.aplicarMicrofoneNaSala();
    await acoes.alternarMicrofone();

    expect(useAudio.getState().mudo).toBe(true);
    expect(estadoDoMicrofone.processado).toBeNull();
  });
});
