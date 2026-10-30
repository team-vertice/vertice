// Voice message: records from the microphone with MediaRecorder, in Opus. Who opens the
// microphone is the caller — so the recording respects the chosen device without
// that the chat depends on the audio of the call.

export interface Recording {
  /**
 * Ends and returns the recorded audio.
 */
  stop: () => Promise<Blob>;
  /**
 * Discard everything.
 */
  cancel: () => void;
  readonly mime: string;
}

// In order of preference; Chromium (Electron) is first.
const FORMATS = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm"];

export function recordingFormat(): string {
  return FORMATS.find((format) => MediaRecorder.isTypeSupported(format)) ?? "";
}

export async function startRecording(
  openMicrophone: () => Promise<MediaStream>,
): Promise<Recording> {
  const stream = await openMicrophone();
  const mime = recordingFormat();
  const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  // The recording microphone is hers alone: ​​close it together, otherwise the LED will stay lit.
  const drop = () => stream.getTracks().forEach((track: MediaStreamTrack) => track.stop());
  recorder.start();

  return {
    mime: recorder.mimeType || mime || "audio/webm",
    stop: () =>
      new Promise((resolve) => {
        recorder.onstop = () => {
          drop();
          resolve(new Blob(chunks, { type: recorder.mimeType || mime || "audio/webm" }));
        };
        recorder.stop();
      }),
    cancel() {
      recorder.onstop = drop;
      if (recorder.state !== "inactive") recorder.stop();
      else drop();
      chunks.length = 0;
    },
  };
}
