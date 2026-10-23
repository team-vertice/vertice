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
  /** Ao entrar numa chamada: segue o estado do microfone (ligado por padrão). */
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
  // Os testes de ponta a ponta podem substituir a captura por um tom conhecido.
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

  /** Abre a captura e deixa o stream processado pronto (não mexe no estado). */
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
   * Ao entrar numa chamada, o microfone segue a escolha da pessoa — ligado por
   * padrão. Sem isto, quem saía desmutado voltava com o ícone aberto e sem
   * áudio nenhum, porque a captura tinha sido fechada na saída.
   */
  async function aplicarMicrofoneNaSala(): Promise<void> {
    if (useAudio.getState().mudo || !useChamada.getState().sala) return;
    if (!(await ligarCaptura())) {
      useAudio.getState().definirMudo(true);
      dependencias.avisar("Permita o acesso ao microfone para falar.");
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
      // Fora de uma chamada o botão é a preferência: nada de segurar o
      // microfone (e nada de pedir permissão) sem estar falando com alguém.
      audio.definirMudo(false);
      dependencias.anunciarPresenca();
      return;
    } else {
      if (!(await ligarCaptura())) {
        dependencias.avisar("Permita o acesso ao microfone para falar.");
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
    const surdo = !audio.surdo;
    if (surdo) {
      audio.definirSurdo(true, audio.mudo);
      // Como no Discord, ficar surdo também fecha o microfone.
      // O aviso de microfone fica silenciado; só toca o da surdez.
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
    const surdo = !audio.surdo;
    // Este modo não mexe no microfone; não há nada a reabrir depois.
    audio.definirSurdo(surdo, true);
    dependencias.som("surdez");
    definirVolumeGeral(audio.volumeGeral, surdo);
    dependencias.anunciarPresenca();
  }

  function ajustarVolumeGeral(valor: number): void {
    useAudio.getState().definirVolumeGeral(valor);
    definirVolumeGeral(valor, useAudio.getState().surdo);
  }

  function ajustarVolumeDoParticipante(
    peerId: string,
    nome: string,
    mudanca: Partial<{ voz: number; transmissao: number; silenciado: boolean }>,
  ): void {
    useAudio.getState().ajustarVolume(nome, mudanca);
    dependencias.aplicarVolumesDe(peerId);
  }

  function ajustarGanhoDoMicrofone(valor: number): void {
    useAudio.getState().definirGanhoDoMicrofone(valor);
    microfone.definirGanho(valor);
  }

  function ajustarSensibilidade(valor: number): void {
    useAudio.getState().definirSensibilidade(valor);
    microfone.definirSensibilidade(valor);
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
    const novo = await microfone.aplicarPreferencias(
      estadoDoMicrofone.bruto,
      novas,
      useAudio.getState().microfoneId,
    );
    if (!novo || novo === estadoDoMicrofone.bruto) return;
    estadoDoMicrofone.bruto = novo;
    estadoDoMicrofone.processado = microfone.processar(
      novo,
      useAudio.getState().ganhoDoMicrofone,
      useAudio.getState().sensibilidade,
    );
    await dependencias.atualizarTracks();
  }

  async function trocarMicrofone(id: string): Promise<void> {
    const audio = useAudio.getState();
    audio.definirMicrofoneId(id);
    if (audio.mudo) return;
    // Fecha a antiga antes de abrir a nova: assim a captura não herda a fonte anterior.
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
      dependencias.avisar("Não consegui abrir esse microfone.");
    }
    await dependencias.atualizarTracks();
    dependencias.anunciarPresenca();
  }

  async function trocarSaida(id: string): Promise<void> {
    useAudio.getState().definirSaidaId(id);
    if (!(await definirSaida(id)))
      dependencias.avisar(
        "Essa saída de som não está disponível; usando a padrão do sistema.",
      );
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
