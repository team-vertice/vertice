import { describe, expect, it } from "vitest";
import { whoToShowOnStage, type StageCandidate } from "./stage";

const candidate = (extra: Partial<StageCandidate> = {}): StageCandidate => ({
  id: "ana",
  sharing: true,
  track: { readyState: "live", muted: false },
  ...extra,
});

describe("who appears on stage", () => {
  it("shows who is sharing with image", () => {
    expect(whoToShowOnStage([candidate()], [])).toEqual(["ana"]);
  });

  it("does not show who did not announce sharing", () => {
    expect(whoToShowOnStage([candidate({ sharing: false })], [])).toEqual([]);
  });

  it("does not show those who do not yet have a track", () => {
    expect(whoToShowOnStage([candidate({ track: null })], [])).toEqual([]);
  });

  it("takes it off stage when the track ends", () => {
    const ended = candidate({ track: { readyState: "ended", muted: false } });
    expect(whoToShowOnStage([ended], ["ana"])).toEqual([]);
  });

  it("waits for the first image before opening the panel", () => {
    const muted = candidate({ track: { readyState: "live", muted: true } });
    expect(whoToShowOnStage([muted], [])).toEqual([]);
  });

  it("keeps the panel when the screen stops and the track is muted", () => {
    // This is the "blinking" case: a stopped screen pauses the encoder, the track remains
    // muted and the panel disappears. The last frame must remain on the screen.
    const muted = candidate({ track: { readyState: "live", muted: true } });
    expect(whoToShowOnStage([muted], ["ana"])).toEqual(["ana"]);
  });

  it("a stopped screen does not take down someone else's panel", () => {
    const list = [
      candidate({ id: "ana", track: { readyState: "live", muted: true } }),
      candidate({ id: "bia" }),
    ];
    expect(whoToShowOnStage(list, ["ana"])).toEqual(["ana", "bia"]);
  });
});
