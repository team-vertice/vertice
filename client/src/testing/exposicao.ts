// Test surface. It is only mounted when the page is opened with ?teste=1 —
// It's the end-to-end harness that asks for it, and it never happens in normal use.
//
// The names are those that the scripts already used before the migration: what changed was
// the engine underneath, not what needs to be looked at.
import { cacheDeSons, tocarAviso } from "@/lib/audio/avisos";
import { saidasDeReproducao, obterContexto, obterMaster, obterVozes } from "@/lib/audio/grafo";
import { cadeiaAplicada } from "@/lib/audio/microfone";
import { ganhoDoPortao, relatorioDoCancelador } from "@/lib/audio/protecao";
import {
  alternarMicrofone,
  alternarSurdez,
  definirCapturaDeMicrofone,
  internos,
  publicarSomDaTransmissaoParaTeste,
} from "@/lib/runtime";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";
import { useTransmissao } from "@/stores/transmissao";
import type { AvisoSonoro } from "@/types/domain";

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
      return useChamada.getState().autenticado;
    },
    get room() {
      return useChamada.getState().sala;
    },
    get muted() {
      return useAudio.getState().mudo;
    },
    get deafened() {
      return useAudio.getState().surdo;
    },
    get avisosSonoros() {
      return useAudio.getState().avisosSonoros;
    },
    get micPrefs() {
      return useAudio.getState().preferenciasDoMicrofone;
    },
    get qualidade() {
      return useTransmissao.getState().qualidade;
    },
    get screenSharing() {
      return useTransmissao.getState().compartilhando;
    },
    get modo() {
      return useTransmissao.getState().modo;
    },
    get transmissoes() {
      return useTransmissao.getState().transmissoes;
    },
    get microfone() {
      return cadeiaAplicada();
    },
    get reconectando() {
      return useChamada.getState().situacao === "reconectando";
    },
    get socket() {
      return internos().sinalizacao.socket;
    },
    get micStream() {
      return internos().microfoneProcessado;
    },
    get micSource() {
      return internos().microfoneBruto;
    },
    get screenStream() {
      return internos().telaStream;
    },
    get systemAudioStream() {
      return internos().somDaTransmissao;
    },
    /**
 * The system sound as captured, before mix-minus and gate.
 */
    get systemAudioRaw() {
      return internos().somDaTransmissaoBruto;
    },
    /**
 * Map with the old names (connection/remoteStream) that the routes read.
 */
    get peers() {
      const names = useChamada.getState().participantes;
      return new Map(
        internos()
          .pares.listar()
          .map((par) => [
            par.id,
            {
              id: par.id,
              name: names.find((person) => person.id === par.id)?.nome ?? null,
              connection: par.conexao,
              remoteStream: par.fluxoRemoto,
              // Channels negotiated with this person: this is what it says if the channel
              // voice or transmission sound exists on this side.
              trilhas: internos().pares.trilhasRecebidas(par.id),
            },
          ]),
      );
    },
  };

  alvo.playback = {
    get context() {
      return obterContexto();
    },
    get master() {
      return obterMaster();
    },
    /**
 * Barring the voices of others: this is what deafness silences.
 */
    get vozes() {
      return obterVozes();
    },
    get saidas() {
      return saidasDeReproducao();
    },
  };

  alvo.duck = {
    get gain() {
      const value = ganhoDoPortao();
      return value === null ? null : { gain: { value: value } };
    },
  };

  alvo.mixMinus = {
    get relatorio() {
      return relatorioDoCancelador();
    },
  };

  // Actions that the script needs to trigger without going through a click — touching a
  // isolated warning, for example, that in real life comes from a room event.
  alvo.avisos = {
    tocar: (event: AvisoSonoro) =>
      tocarAviso(event, useAudio.getState().avisosSonoros),
    decodificados: () => cacheDeSons(),
    definirAtivos: (ativo: boolean) =>
      useAudio.getState().definirAvisosSonoros(ativo),
  };

  alvo.share = {
    get audioExcludesSelf() {
      return internos().capturaExcluiProprio;
    },
  };

  alvo.acoes = {
    alternarSurdez,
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
      const contexto = obterContexto();
      if (!contexto) throw new Error("sem contexto de áudio");
      await contexto.resume();
      const oscilador = contexto.createOscillator();
      const ganho = contexto.createGain();
      const destination = contexto.createMediaStreamDestination();
      oscilador.frequency.value = hz;
      ganho.gain.value = volume;
      oscilador.connect(ganho).connect(destination);
      ganhoDoTom = ganho;
      oscilador.start();
      definirCapturaDeMicrofone(async () => destination.stream);
      if (!useAudio.getState().mudo) await alternarMicrofone();
      await alternarMicrofone();
      return { tocando: !useAudio.getState().mudo };
    },
    /**
 * Publishes a tone as system sound. There is no browser path
 * screenshot, so this is how the other side gains a channel of
 * actual transmission for the controls to act upon.
 */
    async transmitirTomComoSistema(hz = 520, volume = 0.25) {
      const contexto = obterContexto();
      if (!contexto) throw new Error("sem contexto de áudio");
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
      await publicarSomDaTransmissaoParaTeste(destination.stream);
      return { transmitindo: true };
    },
  };

  // What's actually coming out, with each track's bandwidth limit: it's like
  // os roteiros conferem qualidade e taxa de envio.
  alvo.trilhasEnviadas = () => internos().pares.trilhasEnviadas();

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
