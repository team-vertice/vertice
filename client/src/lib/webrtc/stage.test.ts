import { describe, expect, it } from "vitest";
import { whoToShowOnStage, type StageCandidate } from "./stage";

const candidato = (extra: Partial<StageCandidate> = {}): StageCandidate => ({
  id: "ana",
  compartilhando: true,
  track: { readyState: "live", muted: false },
  ...extra,
});

describe("quem aparece no palco", () => {
  it("shows who is sharing with image", () => {
    expect(whoToShowOnStage([candidato()], [])).toEqual(["ana"]);
  });

  it("does not show who did not announce sharing", () => {
    expect(whoToShowOnStage([candidato({ compartilhando: false })], [])).toEqual([]);
  });

  it("does not show those who do not yet have a track", () => {
    expect(whoToShowOnStage([candidato({ track: null })], [])).toEqual([]);
  });

  it("takes it off stage when the track ends", () => {
    const encerrada = candidato({ track: { readyState: "ended", muted: false } });
    expect(whoToShowOnStage([encerrada], ["ana"])).toEqual([]);
  });

  it("wait for the first image before opening the panel", () => {
    const muda = candidato({ track: { readyState: "live", muted: true } });
    expect(whoToShowOnStage([muda], [])).toEqual([]);
  });

  it("keeps the panel when the screen stops and the track is muted", () => {
    // This is the case of "blinking": a stopped screen pauses the encoder, the track remains
    // changes and the panel disappears. The last frame must remain on the screen.
    const muda = candidato({ track: { readyState: "live", muted: true } });
    expect(whoToShowOnStage([muda], ["ana"])).toEqual(["ana"]);
  });

  it("a stopped screen doesn't take down someone else's panel", () => {
    const list = [
      candidato({ id: "ana", track: { readyState: "live", muted: true } }),
      candidato({ id: "bia" }),
    ];
    expect(whoToShowOnStage(list, ["ana"])).toEqual(["ana", "bia"]);
  });
});
