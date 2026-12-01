import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startRecording } from "./recorder";

class FakeRecorder {
  static isTypeSupported = (format: string) => format === "audio/webm;codecs=opus";
  state: RecordingState = "inactive";
  mimeType: string;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(_fluxo: MediaStream, options?: { mimeType?: string }) {
    this.mimeType = options?.mimeType ?? "";
  }
  start() {
    this.state = "recording";
  }
  stop() {
    this.ondataavailable?.({ data: new Blob(["voz"], { type: this.mimeType }) });
    this.state = "inactive";
    this.onstop?.();
  }
}

function fakeMicrophone() {
  const track = { stop: vi.fn() };
  return { track, stream: { getTracks: () => [track] } as unknown as MediaStream };
}

describe("voice recording", () => {
  beforeEach(() => vi.stubGlobal("MediaRecorder", FakeRecorder));
  afterEach(() => vi.unstubAllGlobals());

  it("records in Opus and returns the audio when stopped", async () => {
    const { stream } = fakeMicrophone();
    const recording = await startRecording(async () => stream);
    const audio = await recording.stop();
    expect(audio.type).toBe("audio/webm;codecs=opus");
    expect(audio.size).toBeGreaterThan(0);
  });

  it("closes the microphone when stopping and canceling", async () => {
    const stopped = fakeMicrophone();
    await (await startRecording(async () => stopped.stream)).stop();
    expect(stopped.track.stop).toHaveBeenCalled();

    const cancelled = fakeMicrophone();
    (await startRecording(async () => cancelled.stream)).cancel();
    expect(cancelled.track.stop).toHaveBeenCalled();
  });
});
