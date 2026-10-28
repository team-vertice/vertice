import { i18n } from "@/i18n";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";
import type { AvisoSonoro } from "@/types/domain";
import { definirSaida, definirVolumeGeral } from "../audio/grafo";
import * as microfone from "../audio/microfone";

export const estadoDoMicrofone: {
  bruto: MediaStream | null;
  processado: MediaStream | null;
} = {
  bruto: null,
  processado: null,
};

type CapturarMicrofone = (
  restricoes: MediaTrackConstraints,
) => Promise<MediaStream>;

export function criarAcoesDeAudio(dependencias: {
  avisar: (mensagem: string) => void;
  anunciarPresenca: () => void;
  som: (evento: AvisoSonoro) => void;
  aplicarVolumesDe: (peerId: string) => void;
  atualizarTracks: () => Promise<void>;
}): {
  definirCapturaDeMicrofone: (captura: CapturarMicrofone | null) => void;
  alternarMicrofone: () => Promise<void>;
  /**
 * When joining a call: monitors the microphone status (on by default).
 */
  aplicarMicrofoneNaSala: () => Promise<void>;
  pararMicrofone: () => void;
  alternarSurdez: () => Promise<void>;
  alternarSoSom: () => void;
  ajustarVolumeGeral: (valor: number) => void;
  ajustarVolumeDoParticipante: (
    peerId: string,
    nome: string,
    mudanca: Partial<{
      voz: number;
      transmissao: number;
      silenciado: boolean;
    }>,
  ) => void;
  ajustarGanhoDoMicrofone: (valor: number) => void;
  ajustarSensibilidade: (valor: number) => void;
  trocarPreferenciasDoMicrofone: (
    mudanca: Partial<{
      noiseSuppression: boolean;
      echoCancellation: boolean;
      autoGainControl: boolean;
    }>,
  ) => Promise<void>;
  trocarMicrofone: (id: string) => Promise<void>;
  trocarSaida: (id: string) => Promise<void>;
  nivelDoMicrofone: typeof microfone.nivelDoMicrofone;
} {
  // End-to-end tests can replace the capture with a known tone.
  let capturarMicrofone: CapturarMicrofone = (restricoes) =>
    navigator.mediaDevices.getUserMedia({ audio: restricoes });

  function definirCapturaDeMicrofone(
    captura: CapturarMicrofone | null,
  ): void {
    capturarMicrofone =
      captura ??
      ((restricoes) =>
        navigator.mediaDevices.getUserMedia({ audio: restricoes }));
  }

  /**
 * Open the capture and leave the processed stream ready (does not change the state).
 */
  async function ligarCaptura(): Promise<boolean> {
    const audio = useAudio.getState();
    if (estadoDoMicrofone.processado) return true;
    try {
      const bruto = (
        await microfone.capturarDispositivo(
          capturarMicrofone,
          audio.preferenciasDoMicrofone,
          audio.microfoneId,
        )
      ).fluxo;
      estadoDoMicrofone.bruto = bruto;
      estadoDoMicrofone.processado = microfone.processar(
        bruto,
        audio.ganhoDoMicrofone,
        audio.sensibilidade,
      );
      return true;
    } catch {
      return false;
    }
  }

  /**
 * When joining a call, the microphone follows the person's choice — turned on by
 * default. Without this, whoever left unmuted would return with the icon open and without
 * no audio, because the capture had been closed at the output.
 */
  async function aplicarMicrofoneNaSala(): Promise<void> {
    if (useAudio.getState().mudo || !useChamada.getState().sala) return;
    if (!(await ligarCaptura())) {
      useAudio.getState().definirMudo(true);
      dependencias.avisar(i18n.t("runtime.micPermission"));
      dependencias.anunciarPresenca();
      return;
    }
    await dependencias.atualizarTracks();
    dependencias.anunciarPresenca();
  }

  async function alternarMicrofone(): Promise<void> {
    const audio = useAudio.getState();
    if (!audio.mudo) {
      pararMicrofone();
      audio.definirMudo(true);
    } else if (!useChamada.getState().sala) {
      // Outside of a call, the button is preferred: no holding down the
      // microphone (and no asking permission) without talking to someone.
      audio.definirMudo(false);
      dependencias.anunciarPresenca();
      return;
    } else {
      if (!(await ligarCaptura())) {
        dependencias.avisar(i18n.t("runtime.micPermission"));
        audio.definirMudo(true);
        dependencias.anunciarPresenca();
        return;
      }
      audio.definirMudo(false);
    }
    await dependencias.atualizarTracks();
    dependencias.anunciarPresenca();
    dependencias.som("microfone");
  }

  function pararMicrofone(): void {
    estadoDoMicrofone.processado
      ?.getTracks()
      .forEach((track) => track.stop());
    estadoDoMicrofone.bruto?.getTracks().forEach((track) => track.stop());
    microfone.encerrar();
    estadoDoMicrofone.processado = null;
    estadoDoMicrofone.bruto = null;
  }

  async function alternarSurdez(): Promise<void> {
    const audio = useAudio.getState();
    const deafened = !audio.surdo;
    if (deafened) {
      audio.definirSurdo(true, audio.mudo);
      // Like Discord, going deafened also closes the microphone.
      // The microphone warning is muted; it only touches on deafness.
      if (!audio.mudo) await alternarMicrofone();
      dependencias.som("surdez");
    } else {
      audio.definirSurdo(false);
      dependencias.som("surdez");
      if (
        audio.microfoneAntesDaSurdez === false &&
        useAudio.getState().mudo
      )
        await alternarMicrofone();
    }
    definirVolumeGeral(
      useAudio.getState().volumeGeral,
      useAudio.getState().surdo,
    );
    dependencias.anunciarPresenca();
  }

  function alternarSoSom(): void {
    const audio = useAudio.getState();
    const deafened = !audio.surdo;
    // This mode does not affect the microphone; there is nothing to reopen later.
    audio.definirSurdo(deafened, true);
    dependencias.som("surdez");
    definirVolumeGeral(audio.volumeGeral, deafened);
    dependencias.anunciarPresenca();
  }

  function ajustarVolumeGeral(value: number): void {
    useAudio.getState().definirVolumeGeral(value);
    definirVolumeGeral(value, useAudio.getState().surdo);
  }

  function ajustarVolumeDoParticipante(
    peerId: string,
    name: string,
    mudanca: Partial<{ voz: number; transmissao: number; silenciado: boolean }>,
  ): void {
    useAudio.getState().ajustarVolume(name, mudanca);
    dependencias.aplicarVolumesDe(peerId);
  }

  function ajustarGanhoDoMicrofone(value: number): void {
    useAudio.getState().definirGanhoDoMicrofone(value);
    microfone.definirGanho(value);
  }

  function ajustarSensibilidade(value: number): void {
    useAudio.getState().definirSensibilidade(value);
    microfone.definirSensibilidade(value);
  }

  async function trocarPreferenciasDoMicrofone(
    mudanca: Partial<{
      noiseSuppression: boolean;
      echoCancellation: boolean;
      autoGainControl: boolean;
    }>,
  ): Promise<void> {
    const audio = useAudio.getState();
    audio.definirPreferencias(mudanca);
    const novas = useAudio.getState().preferenciasDoMicrofone;
    const newItem = await microfone.aplicarPreferencias(
      estadoDoMicrofone.bruto,
      novas,
      useAudio.getState().microfoneId,
    );
    if (!newItem || newItem === estadoDoMicrofone.bruto) return;
    estadoDoMicrofone.bruto = newItem;
    estadoDoMicrofone.processado = microfone.processar(
      newItem,
      useAudio.getState().ganhoDoMicrofone,
      useAudio.getState().sensibilidade,
    );
    await dependencias.atualizarTracks();
  }

  async function trocarMicrofone(id: string): Promise<void> {
    const audio = useAudio.getState();
    audio.definirMicrofoneId(id);
    if (audio.mudo) return;
    // Closes the old one before opening the new one: this way the capture does not inherit the previous source.
    pararMicrofone();
    try {
      const bruto = (
        await microfone.capturarDispositivo(
          capturarMicrofone,
          audio.preferenciasDoMicrofone,
          id,
        )
      ).fluxo;
      estadoDoMicrofone.bruto = bruto;
      estadoDoMicrofone.processado = microfone.processar(
        bruto,
        audio.ganhoDoMicrofone,
        audio.sensibilidade,
      );
    } catch {
      audio.definirMudo(true);
      dependencias.avisar(i18n.t("runtime.micOpenFailed"));
    }
    await dependencias.atualizarTracks();
    dependencias.anunciarPresenca();
  }

  async function trocarSaida(id: string): Promise<void> {
    useAudio.getState().definirSaidaId(id);
    if (!(await definirSaida(id)))
      dependencias.avisar(i18n.t("runtime.outputUnavailable"));
  }

  return {
    definirCapturaDeMicrofone,
    alternarMicrofone,
    aplicarMicrofoneNaSala,
    pararMicrofone,
    alternarSurdez,
    alternarSoSom,
    ajustarVolumeGeral,
    ajustarVolumeDoParticipante,
    ajustarGanhoDoMicrofone,
    ajustarSensibilidade,
    trocarPreferenciasDoMicrofone,
    trocarMicrofone,
    trocarSaida,
    nivelDoMicrofone: microfone.nivelDoMicrofone,
  };
}
