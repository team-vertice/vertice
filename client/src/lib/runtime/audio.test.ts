import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";
import type { Room } from "@/types/signaling";

const captureDevice = vi.hoisted(() => vi.fn());

vi.mock("@/lib/audio/microphone", () => ({
  captureDevice,
  processMicrophone: vi.fn((raw) => raw),
  closeMicrophone: vi.fn(),
  microphoneLevel: () => 0,
  applyPreferences: vi.fn(),
  setGain: vi.fn(),
  compensatedGain: (value: number) => value,
  setSensitivity: vi.fn(),
}));
vi.mock("@/lib/audio/graph", () => ({
  setOutput: vi.fn(async () => true),
  setMasterVolume: vi.fn(),
  getContext: vi.fn(() => null),
}));

const { createAudioActions, microphoneState } = await import("./audio");

const ROOM: Room = {
  code: "PATIO",
  roomName: "Pátio",
  description: "",
  icon: "⌁",
  kind: "voice",
};

function makeStream(readyState = "live") {
  const track: {
    readyState: string;
    stop: ReturnType<typeof vi.fn>;
    addEventListener: ReturnType<typeof vi.fn>;
  } = {
    readyState,
    stop: vi.fn(() => {
      track.readyState = "ended";
    }),
    addEventListener: vi.fn(),
  };
  return {
    getTracks: () => [track],
    getAudioTracks: () => [track],
  };
}

function create() {
  const events = {
    notices: [] as string[],
    presence: 0,
    sounds: [] as string[],
    soundOn: [] as boolean[],
    tracks: 0,
  };
  const actions = createAudioActions({
    notify: (message) => events.notices.push(message),
    announcePresence: () => {
      events.presence += 1;
    },
    sound: (event, on = false) => {
      events.sounds.push(event);
      events.soundOn.push(on);
    },
    applyVolumesOf: () => {},
    updateTracks: async () => {
      events.tracks += 1;
    },
  });
  return { actions, events };
}

describe("microphone in calls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    microphoneState.raw = null;
    microphoneState.processed = null;
    captureDevice.mockImplementation(async () => ({ stream: makeStream() }));
    useAudio.setState({ muted: false, deafened: false, microphoneBeforeDeafening: true });
    useCall.setState({ room: null });
  });

  it("the default is unmuted — the call is not muted", () => {
    expect(useAudio.getInitialState().muted).toBe(false);
  });

  it("entering unmuted opens the capture: no 'unmuted' and no audio", async () => {
    useCall.setState({ room: ROOM });
    const { actions, events } = create();
    await actions.applyMicrophoneInRoom();

    expect(captureDevice).toHaveBeenCalledTimes(1);
    expect(events.tracks).toBe(1);
    expect(events.presence).toBe(1);
    expect(useAudio.getState().muted).toBe(false);
  });

  it("entering muted does not open the microphone", async () => {
    useCall.setState({ room: ROOM });
    useAudio.setState({ muted: true });
    const { actions, events } = create();
    await actions.applyMicrophoneInRoom();

    expect(captureDevice).not.toHaveBeenCalled();
    expect(events.presence).toBe(0);
  });

  it("without permission, the room warns and is muted (without promising audio that doesn't exist)", async () => {
    useCall.setState({ room: ROOM });
    captureDevice.mockRejectedValue(new Error("denied"));
    const { actions, events } = create();
    await actions.applyMicrophoneInRoom();

    expect(useAudio.getState().muted).toBe(true);
    expect(events.notices[0]).toMatch(/microfone/i);
    expect(events.presence).toBe(1);
  });

  it("outside of the call, the button is just the preference: don't hold the microphone", async () => {
    useAudio.setState({ muted: true });
    const { actions, events } = create();
    await actions.toggleMicrophone();

    expect(useAudio.getState().muted).toBe(false);
    expect(captureDevice).not.toHaveBeenCalled();
    expect(events.presence).toBe(1);
    expect(events.sounds).toContain("microphone");
    expect(events.soundOn.at(-1)).toBe(true);
  });

  it("inside the call, unmuting opens the microphone for real", async () => {
    useCall.setState({ room: ROOM });
    useAudio.setState({ muted: true });
    const { actions, events } = create();
    await actions.toggleMicrophone();

    expect(captureDevice).toHaveBeenCalledTimes(1);
    expect(useAudio.getState().muted).toBe(false);
    expect(events.tracks).toBe(1);
    expect(events.sounds).toContain("microphone");
    expect(events.soundOn.at(-1)).toBe(true);
  });

  it("muting closes the capture and maintains the preference for the next call", async () => {
    useCall.setState({ room: ROOM });
    const { actions, events } = create();
    await actions.applyMicrophoneInRoom();
    await actions.toggleMicrophone();

    expect(useAudio.getState().muted).toBe(true);
    expect(microphoneState.processed).toBeNull();
    expect(events.sounds).toContain("microphone");
    expect(events.soundOn.at(-1)).toBe(false);
  });

  it("deafening and undeafening announce opposite sounds", async () => {
    useAudio.setState({ muted: true, deafened: false, microphoneBeforeDeafening: true });
    const { actions, events } = create();

    await actions.toggleDeafened();
    expect(useAudio.getState().deafened).toBe(true);
    expect(events.sounds).toContain("deafened");
    expect(events.soundOn.at(-1)).toBe(false);

    await actions.toggleDeafened();
    expect(useAudio.getState().deafened).toBe(false);
    expect(events.soundOn.at(-1)).toBe(true);
  });

  it("reopens the capture when the old device track ended", async () => {
    useCall.setState({ room: ROOM });
    const { actions } = create();
    await actions.applyMicrophoneInRoom();
    expect(captureDevice).toHaveBeenCalledTimes(1);

    const dead = makeStream("ended") as unknown as MediaStream;
    microphoneState.raw = dead;
    microphoneState.processed = dead;
    await actions.applyMicrophoneInRoom();

    expect(captureDevice).toHaveBeenCalledTimes(2);
    expect(useAudio.getState().muted).toBe(false);
  });

  it("mutes while the device is gone and restores it when it returns", async () => {
    useCall.setState({ room: ROOM });
    const { actions, events } = create();
    const enumerateDevices = vi.fn();
    const original = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { enumerateDevices },
    });
    try {
      enumerateDevices.mockResolvedValueOnce([]);
      await actions.recoverMicrophoneAfterDeviceChange();
      expect(useAudio.getState().muted).toBe(true);
      expect(events.notices.some((item) => /desconectado/i.test(item))).toBe(
        true,
      );

      enumerateDevices.mockResolvedValueOnce([
        { kind: "audioinput", deviceId: "mic" },
      ]);
      await actions.recoverMicrophoneAfterDeviceChange();
      expect(captureDevice).toHaveBeenCalledTimes(1);
      expect(useAudio.getState().muted).toBe(false);
      expect(events.notices.some((item) => /reconectado/i.test(item))).toBe(
        true,
      );
    } finally {
      if (original)
        Object.defineProperty(navigator, "mediaDevices", original);
      else delete (navigator as { mediaDevices?: unknown }).mediaDevices;
    }
  });
});
