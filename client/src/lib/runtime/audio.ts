import { i18n } from "@/i18n";
import { noiseSuppression } from "@/lib/noise";
import type { NoiseInsert } from "@/lib/noise";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";
import type { NoiseSuppressionMode, SoundNotice } from "@/types/domain";
import { definirSaida, getContext, setMasterVolume } from "../audio/graph";
import * as microfone from "../audio/microphone";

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

export function createAudioActions(dependencias: {
  avisar: (mensagem: string) => void;
  anunciarPresenca: () => void;
  som: (evento: SoundNotice, ligado?: boolean) => void;
  aplicarVolumesDe: (peerId: string) => void;
  atualizarTracks: () => Promise<void>;
}): {
  setMicrophoneCapture: (captura: CapturarMicrofone | null) => void;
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
  trocarModoDeSupressao: (mode: NoiseSuppressionMode) => Promise<void>;
  microphoneLevel: typeof microfone.microphoneLevel;
} {
  // End-to-end tests can replace the capture with a known tone.
  let capturarMicrofone: CapturarMicrofone = (restricoes) =>
    navigator.mediaDevices.getUserMedia({ audio: restricoes });

  function setMicrophoneCapture(
    captura: CapturarMicrofone | null,
  ): void {
    capturarMicrofone =
      captura ??
      ((restricoes) =>
        navigator.mediaDevices.getUserMedia({ audio: restricoes }));
  }

  async function prepararSupressao(): Promise<NoiseInsert | null> {
    const requested = useAudio.getState().supressaoDeRuido;
    const preparo = await noiseSuppression.prepare(getContext(), requested);
    if (preparo.mode !== requested) {
      // The browser suppressor is the safe fallback; the store keeps the
      // constraint and the UI shows the effective mode.
      useAudio.getState().definirSupressaoDeRuido(preparo.mode);
      dependencias.avisar(i18n.t("runtime.noiseSuppressionFallback"));
      if (estadoDoMicrofone.bruto) {
        const recapturado = await microfone.aplicarPreferencias(
          estadoDoMicrofone.bruto,
          useAudio.getState().preferenciasDoMicrofone,
          useAudio.getState().microfoneId,
        );
        if (recapturado) estadoDoMicrofone.bruto = recapturado;
      }
    }
    return preparo.insert;
  }

  async function reprocessarMicrofone(): Promise<void> {
    if (!estadoDoMicrofone.bruto || useAudio.getState().mudo) return;
    microfone.closeMicrophone();
    const insert = await prepararSupressao();
    if (!estadoDoMicrofone.bruto || useAudio.getState().mudo) {
      await insert?.dispose();
      return;
    }
    estadoDoMicrofone.processado = microfone.processMicrophone(
      estadoDoMicrofone.bruto,
      microfone.compensatedGain(
        useAudio.getState().ganhoDoMicrofone,
        useAudio.getState().supressaoDeRuido,
      ),
      useAudio.getState().sensibilidade,
      insert,
    );
    await dependencias.atualizarTracks();
  }

  /**
 * Open the capture and leave the processed stream ready (does not change the state).
 */
  async function ligarCaptura(): Promise<boolean> {
    if (estadoDoMicrofone.processado) return true;
    let insert: NoiseInsert | null = null;
    try {
      insert = await prepararSupressao();
      const bruto = (
        await microfone.capturarDispositivo(
          capturarMicrofone,
          useAudio.getState().preferenciasDoMicrofone,
          useAudio.getState().microfoneId,
        )
      ).fluxo;
      estadoDoMicrofone.bruto = bruto;
      estadoDoMicrofone.processado = microfone.processMicrophone(
        bruto,
        microfone.compensatedGain(
          useAudio.getState().ganhoDoMicrofone,
          useAudio.getState().supressaoDeRuido,
        ),
        useAudio.getState().sensibilidade,
        insert,
      );
      return true;
    } catch {
      await insert?.dispose();
      return false;
    }
  }

  /**
 * When joining a call, the microphone follows the person's choice — turned on by
 * default. Without this, whoever left unmuted would return with the icon open and without
 * no audio, because the capture had been closed at the output.
 */
  async function aplicarMicrofoneNaSala(): Promise<void> {
    if (useCall.getState().mudoServidor) return;
    if (useAudio.getState().mudo || !useCall.getState().sala) return;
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
    if (useCall.getState().mudoServidor) {
      dependencias.avisar(i18n.t("runtime.serverMuted"));
      return;
    }
    const audio = useAudio.getState();
    if (!audio.mudo) {
      pararMicrofone();
      audio.definirMudo(true);
    } else if (!useCall.getState().sala) {
      // Outside of a call, the button is preferred: no holding down the
      // microphone (and no asking permission) without talking to someone.
      audio.definirMudo(false);
      dependencias.anunciarPresenca();
      dependencias.som("microphone", true);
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
    dependencias.som("microphone", !useAudio.getState().mudo);
  }

  function pararMicrofone(): void {
    estadoDoMicrofone.processado
      ?.getTracks()
      .forEach((track) => track.stop());
    estadoDoMicrofone.bruto?.getTracks().forEach((track) => track.stop());
    microfone.closeMicrophone();
    estadoDoMicrofone.processado = null;
    estadoDoMicrofone.bruto = null;
  }

  async function alternarSurdez(): Promise<void> {
    if (useCall.getState().surdoServidor) {
      dependencias.avisar(i18n.t("runtime.serverDeafened"));
      return;
    }
    const audio = useAudio.getState();
    const deafened = !audio.surdo;
    if (deafened) {
      audio.definirSurdo(true, audio.mudo);
      // Like Discord, going deafened also closes the microphone.
      // The microphone warning is muted; it only touches on deafness.
      if (!audio.mudo) await alternarMicrofone();
      dependencias.som("deafened", false);
    } else {
      audio.definirSurdo(false);
      dependencias.som("deafened", true);
      if (
        audio.microfoneAntesDaSurdez === false &&
        useAudio.getState().mudo
      )
        await alternarMicrofone();
    }
    setMasterVolume(
      useAudio.getState().volumeGeral,
      useAudio.getState().surdo,
    );
    dependencias.anunciarPresenca();
  }

  function alternarSoSom(): void {
    if (useCall.getState().surdoServidor) {
      dependencias.avisar(i18n.t("runtime.serverDeafened"));
      return;
    }
    const audio = useAudio.getState();
    const deafened = !audio.surdo;
    // This mode does not affect the microphone; there is nothing to reopen later.
    audio.definirSurdo(deafened, true);
    dependencias.som("deafened", !deafened);
    setMasterVolume(audio.volumeGeral, deafened);
    dependencias.anunciarPresenca();
  }

  function ajustarVolumeGeral(value: number): void {
    useAudio.getState().setMasterVolume(value);
    setMasterVolume(value, useAudio.getState().surdo);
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
    const audio = useAudio.getState();
    audio.definirGanhoDoMicrofone(value);
    microfone.setGain(
      microfone.compensatedGain(value, audio.supressaoDeRuido),
    );
  }

  function ajustarSensibilidade(value: number): void {
    useAudio.getState().setSensitivity(value);
    microfone.setSensitivity(value);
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
    if (!newItem) return;
    estadoDoMicrofone.bruto = newItem;
    await reprocessarMicrofone();
  }

  async function trocarMicrofone(id: string): Promise<void> {
    const audio = useAudio.getState();
    audio.definirMicrofoneId(id);
    if (audio.mudo) return;
    // Closes the old one before opening the new one: this way the capture does not inherit the previous source.
    pararMicrofone();
    let insert: NoiseInsert | null = null;
    try {
      insert = await prepararSupressao();
      const bruto = (
        await microfone.capturarDispositivo(
          capturarMicrofone,
          useAudio.getState().preferenciasDoMicrofone,
          id,
        )
      ).fluxo;
      estadoDoMicrofone.bruto = bruto;
      estadoDoMicrofone.processado = microfone.processMicrophone(
        bruto,
        microfone.compensatedGain(
          audio.ganhoDoMicrofone,
          audio.supressaoDeRuido,
        ),
        audio.sensibilidade,
        insert,
      );
    } catch {
      await insert?.dispose();
      audio.definirMudo(true);
      dependencias.avisar(i18n.t("runtime.micOpenFailed"));
    }
    await dependencias.atualizarTracks();
    dependencias.anunciarPresenca();
  }

  async function trocarModoDeSupressao(
    mode: NoiseSuppressionMode,
  ): Promise<void> {
    const audio = useAudio.getState();
    audio.definirSupressaoDeRuido(mode);
    if (!estadoDoMicrofone.bruto || audio.mudo) return;
    const recapturado = await microfone.aplicarPreferencias(
      estadoDoMicrofone.bruto,
      useAudio.getState().preferenciasDoMicrofone,
      useAudio.getState().microfoneId,
    );
    if (recapturado) estadoDoMicrofone.bruto = recapturado;
    await reprocessarMicrofone();
    dependencias.anunciarPresenca();
  }

  async function trocarSaida(id: string): Promise<void> {
    useAudio.getState().definirSaidaId(id);
    if (!(await definirSaida(id)))
      dependencias.avisar(i18n.t("runtime.outputUnavailable"));
  }

  return {
    setMicrophoneCapture,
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
    trocarModoDeSupressao,
    microphoneLevel: microfone.microphoneLevel,
  };
}
