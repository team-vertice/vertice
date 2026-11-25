import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUDIO } from "@/config";
import { SELF, forgetSpeaker, whoIsSpeaking } from "./speech";

const remoteLevel = vi.hoisted(() => ({ value: 0 }));
const microphone = vi.hoisted(() => ({ level: 0, gate: 1 }));

vi.mock("./graph", () => ({ voiceLevelOf: () => remoteLevel.value }));
vi.mock("./microphone", () => ({
  microphoneLevel: () => microphone.level,
  appliedChain: () => ({ gain: 1, gate: microphone.gate, threshold: 0 }),
}));

const loud = AUDIO.speechThreshold * 2;

describe("who is speaking", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    forgetSpeaker();
    remoteLevel.value = 0;
    microphone.level = 0;
    microphone.gate = 1;
  });
  afterEach(() => vi.useRealTimers());

  it("silence doesn’t mark anyone", () => {
    expect(whoIsSpeaking(["ana"], true).size).toBe(0);
  });

  it("marks those who cross the threshold", () => {
    remoteLevel.value = loud;
    expect(whoIsSpeaking(["ana"], true).has("ana")).toBe(true);
  });

  it("hold the mark between syllables", () => {
    remoteLevel.value = loud;
    whoIsSpeaking(["ana"], true);
    remoteLevel.value = 0;
    vi.advanceTimersByTime(AUDIO.speechHold - 50);
    expect(whoIsSpeaking(["ana"], true).has("ana")).toBe(true);
  });

  it("deletes the mark after silence", () => {
    remoteLevel.value = loud;
    whoIsSpeaking(["ana"], true);
    remoteLevel.value = 0;
    vi.advanceTimersByTime(AUDIO.speechHold + 50);
    expect(whoIsSpeaking(["ana"], true).has("ana")).toBe(false);
  });

  it("with the microphone closed I never appear speaking", () => {
    microphone.level = loud;
    expect(whoIsSpeaking([], false).has(SELF)).toBe(false);
  });

  it("with the gate closed neither can I: no one is listening to me", () => {
    microphone.level = loud;
    microphone.gate = 0;
    expect(whoIsSpeaking([], true).has(SELF)).toBe(false);
  });

  it("with the microphone open and sound, I appear", () => {
    microphone.level = loud;
    expect(whoIsSpeaking([], true).has(SELF)).toBe(true);
  });

  it("closing the microphone deletes the mark instantly, without waiting", () => {
    microphone.level = loud;
    whoIsSpeaking([], true);
    expect(whoIsSpeaking([], false).has(SELF)).toBe(false);
  });

  it("forget who left the room", () => {
    remoteLevel.value = loud;
    whoIsSpeaking(["ana"], true);
    remoteLevel.value = 0;
    expect(whoIsSpeaking([], true).size).toBe(0);
  });
});
