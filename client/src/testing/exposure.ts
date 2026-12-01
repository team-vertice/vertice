// Test surface. It is only mounted when the page is opened with ?teste=1 —
// It's the end-to-end harness that asks for it, and it never happens in normal use.
//
// The names are those that the scripts already used before the migration: what changed was
// the engine underneath, not what needs to be looked at.
import { soundCache, playNotice } from "@/lib/audio/notices";
import { playbackOutputs, getContext, getMaster, getVoices } from "@/lib/audio/graph";
import { appliedChain } from "@/lib/audio/microphone";
import { gateGain, cancellerReport } from "@/lib/audio/protection";
import {
  toggleMicrophone,
  toggleDeafened,
  setMicrophoneCapture,
  internals,
  publishStreamSoundForTest,
} from "@/lib/runtime";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";
import { useStreaming } from "@/stores/streaming";
import type { SoundNotice } from "@/types/domain";

/**
 * Test tone gain, to turn it on and off during measurement.
 */
let ganhoDoTom: GainNode | null = null;
/**
 * Oscillator published as system sound; I live as long as the script requires.
 */
let osciladorDoSistema: OscillatorNode | null = null;

export function testeSolicitado(): boolean {
  return new URLSearchParams(location.search).has("teste");
}

export function expor(): void {
  const alvo = window as unknown as Record<string, unknown>;

  alvo.state = {
    get authenticated() {
      return useCall.getState().authenticated;
    },
    get room() {
      return useCall.getState().room;
    },
    get muted() {
      return useAudio.getState().muted;
    },
    get deafened() {
      return useAudio.getState().deafened;
    },
    get soundNotices() {
      return useAudio.getState().soundNotices;
    },
    get micPrefs() {
      return useAudio.getState().microphonePreferences;
    },
    get qualidade() {
      return useStreaming.getState().quality;
    },
    get screenSharing() {
      return useStreaming.getState().sharing;
    },
    get modo() {
      return useStreaming.getState().mode;
    },
    get transmissoes() {
      return useStreaming.getState().streams;
    },
    get microfone() {
      return appliedChain();
    },
    get reconectando() {
      return useCall.getState().connection === "reconnecting";
    },
    get socket() {
      return internals().signaling.socket;
    },
    get micStream() {
      return internals().processedMicrophone;
    },
    get micSource() {
      return internals().rawMicrophone;
    },
    get screenStream() {
      return internals().screenStream;
    },
    get systemAudioStream() {
      return internals().streamSound;
    },
    /**
 * The system sound as captured, before mix-minus and gate.
 */
    get systemAudioRaw() {
      return internals().rawStreamSound;
    },
    /**
 * Map with the old names (connection/remoteStream) that the routes read.
 */
    get peers() {
      const names = useCall.getState().participants;
      return new Map(
        internals()
          .peers.list()
          .map((peer) => [
            peer.id,
            {
              id: peer.id,
              name: names.find((person) => person.id === peer.id)?.name ?? null,
              connection: peer.connection,
              remoteStream: peer.remoteStream,
              // Channels negotiated with this person: this is what it says if the channel
              // voice or transmission sound exists on this side.
              trilhas: internals().peers.receivedTracks(peer.id),
            },
          ]),
      );
    },
  };

  alvo.playback = {
    get context() {
      return getContext();
    },
    get master() {
      return getMaster();
    },
    /**
 * Barring the voices of others: this is what deafness silences.
 */
    get vozes() {
      return getVoices();
    },
    get saidas() {
      return playbackOutputs();
    },
  };

  alvo.duck = {
    get gain() {
      const value = gateGain();
      return value === null ? null : { gain: { value: value } };
    },
  };

  alvo.mixMinus = {
    get relatorio() {
      return cancellerReport();
    },
  };

  // Actions that the script needs to trigger without going through a click — touching a
  // isolated warning, for example, that in real life comes from a room event.
  alvo.avisos = {
    tocar: (event: SoundNotice, ligado = false) =>
      playNotice(event, useAudio.getState().soundNotices, ligado),
    decodificados: () => soundCache(),
    definirAtivos: (ativo: boolean) =>
      useAudio.getState().setSoundNotices(ativo),
  };

  alvo.share = {
    get audioExcludesSelf() {
      return internals().captureExcludesSelf;
    },
  };

  alvo.acoes = {
    toggleDeafened,
    /**
 * Speaks a pure tone through the actual microphone path: capture is switched by
 * an oscillator and the rest remains the same — gain, gate, transceiver, codec.
 * This is what makes it possible to measure the quality of what arrives on the other side.
 */
    /**
 * Turns the tone on and off without recapturing anything: that's how the script says it
 *  in bursts and the other side sees the mark light up and go out.
 */
    definirVolumeDoTom(volume: number) {
      if (ganhoDoTom) ganhoDoTom.gain.value = volume;
    },
    async falarTom(hz = 660, volume = 0.35) {
      const contexto = getContext();
      if (!contexto) throw new Error("no audio context");
      await contexto.resume();
      const oscilador = contexto.createOscillator();
      const ganho = contexto.createGain();
      oscilador.frequency.value = hz;
      ganho.gain.value = volume;
      oscilador.connect(ganho);
      ganhoDoTom = ganho;
      oscilador.start();
      // The capture may already be on. Muting first stops the current stream, and a
      // MediaStreamDestination whose track was stopped does not produce audio again: every
      // capture gets a new destination instead of reusing the old stream.
      const novaSaida = () => {
        const destination = contexto.createMediaStreamDestination();
        ganho.connect(destination);
        return destination.stream;
      };
      setMicrophoneCapture(async () => novaSaida());
      if (!useAudio.getState().muted) await toggleMicrophone();
      await toggleMicrophone();
      return { tocando: !useAudio.getState().muted };
    },
    /**
 * Publishes a tone as system sound. There is no browser path
 * screenshot, so this is how the other side gains a channel of
 * actual transmission for the controls to act upon.
 */
    async transmitirTomComoSistema(hz = 520, volume = 0.25) {
      const contexto = getContext();
      if (!contexto) throw new Error("no audio context");
      await contexto.resume();
      const oscilador = contexto.createOscillator();
      const ganho = contexto.createGain();
      const destination = contexto.createMediaStreamDestination();
      oscilador.frequency.value = hz;
      ganho.gain.value = volume;
      oscilador.connect(ganho).connect(destination);
      // Publishing twice would pile tones; the script may call again.
      osciladorDoSistema?.stop();
      oscilador.start();
      osciladorDoSistema = oscilador;
      await publishStreamSoundForTest(destination.stream);
      return { transmitindo: true };
    },
  };

  // What's actually coming out, with each track's bandwidth limit: it's like
  // os roteiros conferem qualidade e taxa de envio.
  alvo.trilhasEnviadas = () => internals().peers.sentTracks();

  // The list of ICE coming from the server, to the script that proves the TURN.
  alvo.__iceConfig = undefined;
  alvo.ui = ui;
}

/**
 * Shortcuts for scripts to change the interface like a person would:
 *  by data-testid, and triggering the events that React listens to.
 */
function elemento(testId: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
}

function disparar(alvo: HTMLInputElement | HTMLSelectElement, value: string): void {
  // React stores the previous value in the node; touching the property directly does not
  // warn. Writing by the prototype setter is the path it recognizes.
  const prototipo = Object.getPrototypeOf(alvo);
  const descritor = Object.getOwnPropertyDescriptor(prototipo, "value");
  descritor?.set?.call(alvo, value);
  alvo.dispatchEvent(new Event("input", { bubbles: true }));
  alvo.dispatchEvent(new Event("change", { bubbles: true }));
}

export const ui = {
  existe: (testId: string) => Boolean(elemento(testId)),
  elemento,
  texto: (testId: string) => elemento(testId)?.textContent?.trim() ?? null,
  clicar(testId: string) {
    const alvo = elemento(testId);
    alvo?.click();
    return Boolean(alvo);
  },
  definir(testId: string, value: string | number) {
    const alvo = elemento(testId) as HTMLInputElement | HTMLSelectElement | null;
    if (!alvo) return false;
    disparar(alvo, String(value));
    return true;
  },
  marcar(testId: string, ligado: boolean) {
    const alvo = elemento(testId) as HTMLInputElement | null;
    if (!alvo || alvo.checked === ligado) return Boolean(alvo);
    alvo.click(); // checkboxes in React respond to click, not value
    return true;
  },
};
