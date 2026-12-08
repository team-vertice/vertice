import { i18n } from "@/i18n";
import { noiseSuppression } from "@/lib/noise";
import type { NoiseInsert } from "@/lib/noise";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";
import type { NoiseSuppressionMode, SoundNotice } from "@/types/domain";
import { setOutput, getContext, setMasterVolume } from "../audio/graph";
import * as microphone from "../audio/microphone";

export const microphoneState: {
  raw: MediaStream | null;
  processed: MediaStream | null;
} = {
  raw: null,
  processed: null,
};

type CaptureMicrophone = (
  constraints: MediaTrackConstraints,
) => Promise<MediaStream>;

export function createAudioActions(dependencies: {
  notify: (message: string) => void;
  announcePresence: () => void;
  sound: (event: SoundNotice, on?: boolean) => void;
  applyVolumesOf: (peerId: string) => void;
  updateTracks: () => Promise<void>;
}): {
  setMicrophoneCapture: (capture: CaptureMicrophone | null) => void;
  toggleMicrophone: () => Promise<void>;
  /**
   * When joining a call: monitors the microphone status (on by default).
   */
  applyMicrophoneInRoom: () => Promise<void>;
  stopMicrophone: () => void;
  toggleDeafened: () => Promise<void>;
  toggleDeafenedOnly: () => void;
  adjustMasterVolume: (value: number) => void;
  adjustParticipantVolume: (
    peerId: string,
    name: string,
    change: Partial<{
      voz: number;
      transmissao: number;
      silenciado: boolean;
    }>,
  ) => void;
  adjustMicrophoneGain: (value: number) => void;
  adjustSensitivity: (value: number) => void;
  changeMicrophonePreferences: (
    change: Partial<{
      noiseSuppression: boolean;
      echoCancellation: boolean;
      autoGainControl: boolean;
    }>,
  ) => Promise<void>;
  changeMicrophone: (id: string) => Promise<void>;
  changeOutput: (id: string) => Promise<void>;
  changeSuppressionMode: (mode: NoiseSuppressionMode) => Promise<void>;
  microphoneLevel: typeof microphone.microphoneLevel;
} {
  // End-to-end tests can replace the capture with a known tone.
  let captureMicrophone: CaptureMicrophone = (constraints) =>
    navigator.mediaDevices.getUserMedia({ audio: constraints });

  function setMicrophoneCapture(capture: CaptureMicrophone | null): void {
    captureMicrophone =
      capture ??
      ((constraints) =>
        navigator.mediaDevices.getUserMedia({ audio: constraints }));
  }

  async function prepareSuppression(): Promise<NoiseInsert | null> {
    const requested = useAudio.getState().noiseSuppressionMode;
    const prepared = await noiseSuppression.prepare(getContext(), requested);
    if (prepared.mode !== requested) {
      // The browser suppressor is the safe fallback; the store keeps the
      // constraint and the UI shows the effective mode.
      useAudio.getState().setNoiseSuppressionMode(prepared.mode);
      dependencies.notify(i18n.t("runtime.noiseSuppressionFallback"));
      if (microphoneState.raw) {
        const recaptured = await microphone.applyPreferences(
          microphoneState.raw,
          useAudio.getState().microphonePreferences,
          useAudio.getState().microphoneId,
        );
        if (recaptured) microphoneState.raw = recaptured;
      }
    }
    return prepared.insert;
  }

  async function reprocessMicrophone(): Promise<void> {
    if (!microphoneState.raw || useAudio.getState().muted) return;
    microphone.closeMicrophone();
    const insert = await prepareSuppression();
    if (!microphoneState.raw || useAudio.getState().muted) {
      await insert?.dispose();
      return;
    }
    microphoneState.processed = microphone.processMicrophone(
      microphoneState.raw,
      microphone.compensatedGain(
        useAudio.getState().microphoneGain,
        useAudio.getState().noiseSuppressionMode,
      ),
      useAudio.getState().sensitivity,
      insert,
    );
    await dependencies.updateTracks();
  }

  /**
   * Open the capture and leave the processed stream ready (does not change the state).
   */
  async function startCapture(): Promise<boolean> {
    if (microphoneState.processed) return true;
    let insert: NoiseInsert | null = null;
    try {
      insert = await prepareSuppression();
      const raw = (
        await microphone.captureDevice(
          captureMicrophone,
          useAudio.getState().microphonePreferences,
          useAudio.getState().microphoneId,
        )
      ).stream;
      microphoneState.raw = raw;
      microphoneState.processed = microphone.processMicrophone(
        raw,
        microphone.compensatedGain(
          useAudio.getState().microphoneGain,
          useAudio.getState().noiseSuppressionMode,
        ),
        useAudio.getState().sensitivity,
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
  async function applyMicrophoneInRoom(): Promise<void> {
    if (useCall.getState().serverMuted) return;
    const room = useCall.getState().room;
    if (room && room.canSpeak === false) return;
    if (useAudio.getState().muted || !room) return;
    if (!(await startCapture())) {
      useAudio.getState().setMuted(true);
      dependencies.notify(i18n.t("runtime.micPermission"));
      dependencies.announcePresence();
      return;
    }
    await dependencies.updateTracks();
    dependencies.announcePresence();
  }

  async function toggleMicrophone(): Promise<void> {
    if (useCall.getState().serverMuted) {
      dependencies.notify(i18n.t("runtime.serverMuted"));
      return;
    }
    const audio = useAudio.getState();
    if (!audio.muted) {
      stopMicrophone();
      audio.setMuted(true);
    } else if (!useCall.getState().room) {
      // Outside of a call, the button is only a preference: no holding down the
      // microphone (and no asking permission) without talking to someone.
      audio.setMuted(false);
      dependencies.announcePresence();
      dependencies.sound("microphone", true);
      return;
    } else {
      if (!(await startCapture())) {
        dependencies.notify(i18n.t("runtime.micPermission"));
        audio.setMuted(true);
        dependencies.announcePresence();
        return;
      }
      audio.setMuted(false);
    }
    await dependencies.updateTracks();
    dependencies.announcePresence();
    dependencies.sound("microphone", !useAudio.getState().muted);
  }

  function stopMicrophone(): void {
    microphoneState.processed?.getTracks().forEach((track) => track.stop());
    microphoneState.raw?.getTracks().forEach((track) => track.stop());
    microphone.closeMicrophone();
    microphoneState.processed = null;
    microphoneState.raw = null;
  }

  async function toggleDeafened(): Promise<void> {
    if (useCall.getState().serverDeafened) {
      dependencies.notify(i18n.t("runtime.serverDeafened"));
      return;
    }
    const audio = useAudio.getState();
    const deafened = !audio.deafened;
    if (deafened) {
      audio.setDeafened(true, audio.muted);
      // Like Discord, going deafened also closes the microphone.
      // The microphone warning is muted; it only touches on deafness.
      if (!audio.muted) await toggleMicrophone();
      dependencies.sound("deafened", false);
    } else {
      audio.setDeafened(false);
      dependencies.sound("deafened", true);
      if (
        audio.microphoneBeforeDeafening === false &&
        useAudio.getState().muted
      )
        await toggleMicrophone();
    }
    setMasterVolume(
      useAudio.getState().masterVolume,
      useAudio.getState().deafened,
    );
    dependencies.announcePresence();
  }

  function toggleDeafenedOnly(): void {
    if (useCall.getState().serverDeafened) {
      dependencies.notify(i18n.t("runtime.serverDeafened"));
      return;
    }
    const audio = useAudio.getState();
    const deafened = !audio.deafened;
    // This mode does not affect the microphone; there is nothing to reopen later.
    audio.setDeafened(deafened, true);
    dependencies.sound("deafened", !deafened);
    setMasterVolume(audio.masterVolume, deafened);
    dependencies.announcePresence();
  }

  function adjustMasterVolume(value: number): void {
    useAudio.getState().setMasterVolume(value);
    setMasterVolume(value, useAudio.getState().deafened);
  }

  function adjustParticipantVolume(
    peerId: string,
    name: string,
    change: Partial<{ voz: number; transmissao: number; silenciado: boolean }>,
  ): void {
    useAudio.getState().adjustVolume(name, change);
    dependencies.applyVolumesOf(peerId);
  }

  function adjustMicrophoneGain(value: number): void {
    const audio = useAudio.getState();
    audio.setMicrophoneGain(value);
    microphone.setGain(
      microphone.compensatedGain(value, audio.noiseSuppressionMode),
    );
  }

  function adjustSensitivity(value: number): void {
    useAudio.getState().setSensitivity(value);
    microphone.setSensitivity(value);
  }

  async function changeMicrophonePreferences(
    change: Partial<{
      noiseSuppression: boolean;
      echoCancellation: boolean;
      autoGainControl: boolean;
    }>,
  ): Promise<void> {
    const audio = useAudio.getState();
    audio.setPreferences(change);
    const preferences = useAudio.getState().microphonePreferences;
    const nextStream = await microphone.applyPreferences(
      microphoneState.raw,
      preferences,
      useAudio.getState().microphoneId,
    );
    if (!nextStream) return;
    microphoneState.raw = nextStream;
    await reprocessMicrophone();
  }

  async function changeMicrophone(id: string): Promise<void> {
    const audio = useAudio.getState();
    audio.setMicrophoneId(id);
    if (audio.muted) return;
    // Closes the old one before opening the new one: this way the capture does not inherit the previous source.
    stopMicrophone();
    let insert: NoiseInsert | null = null;
    try {
      insert = await prepareSuppression();
      const raw = (
        await microphone.captureDevice(
          captureMicrophone,
          useAudio.getState().microphonePreferences,
          id,
        )
      ).stream;
      microphoneState.raw = raw;
      microphoneState.processed = microphone.processMicrophone(
        raw,
        microphone.compensatedGain(
          audio.microphoneGain,
          audio.noiseSuppressionMode,
        ),
        audio.sensitivity,
        insert,
      );
    } catch {
      await insert?.dispose();
      audio.setMuted(true);
      dependencies.notify(i18n.t("runtime.micOpenFailed"));
    }
    await dependencies.updateTracks();
    dependencies.announcePresence();
  }

  async function changeSuppressionMode(
    mode: NoiseSuppressionMode,
  ): Promise<void> {
    const audio = useAudio.getState();
    audio.setNoiseSuppressionMode(mode);
    if (!microphoneState.raw || audio.muted) return;
    const recaptured = await microphone.applyPreferences(
      microphoneState.raw,
      useAudio.getState().microphonePreferences,
      useAudio.getState().microphoneId,
    );
    if (recaptured) microphoneState.raw = recaptured;
    await reprocessMicrophone();
    dependencies.announcePresence();
  }

  async function changeOutput(id: string): Promise<void> {
    useAudio.getState().setOutputId(id);
    if (!(await setOutput(id)))
      dependencies.notify(i18n.t("runtime.outputUnavailable"));
  }

  return {
    setMicrophoneCapture,
    toggleMicrophone,
    applyMicrophoneInRoom,
    stopMicrophone,
    toggleDeafened,
    toggleDeafenedOnly,
    adjustMasterVolume,
    adjustParticipantVolume,
    adjustMicrophoneGain,
    adjustSensitivity,
    changeMicrophonePreferences,
    changeMicrophone,
    changeOutput,
    changeSuppressionMode,
    microphoneLevel: microphone.microphoneLevel,
  };
}
