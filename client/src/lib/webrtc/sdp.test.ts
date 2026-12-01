import { describe, expect, it } from "vitest";
import { adjustAudioSdp } from "./sdp";

const sdp = (lines: string[]) => lines.join("\r\n");

const base = sdp([
  "v=0",
  "a=group:BUNDLE 0 1 2",
  "m=audio 9 UDP/TLS/RTP/SAVPF 111",
  "a=rtpmap:111 opus/48000/2",
  "a=fmtp:111 minptime=10;useinbandfec=1",
  "m=audio 9 UDP/TLS/RTP/SAVPF 111",
  "a=rtpmap:111 opus/48000/2",
  "a=fmtp:111 minptime=10;useinbandfec=1",
  "m=video 9 UDP/TLS/RTP/SAVPF 96",
  "a=rtpmap:96 VP8/90000",
]);

const fmtpOf = (section: string) =>
  section.match(/a=fmtp:111 ([^\r\n]*)/)?.[1] ?? null;

describe("adjusting the audio SDP", () => {
  it("asks for stereo and the chosen rate", () => {
    const voice = adjustAudioSdp(base, 256_000).split("\r\nm=")[1] ?? "";
    expect(voice).toContain("stereo=1");
    expect(voice).toContain("maxaveragebitrate=256000");
  });

  it("gives identical parameters to both audio m-lines", () => {
    // They divide payload 111 within the same BUNDLE; different parameters
    // are codec collision, and the browser delivers choppy audio in both
    // channels when this happens.
    const sections = adjustAudioSdp(base, 128_000).split("\r\nm=");
    expect(fmtpOf(sections[1] ?? "")).toBe(fmtpOf(sections[2] ?? ""));
    expect(fmtpOf(sections[1] ?? "")).toContain("maxaveragebitrate=128000");
  });

  it("does not touch the video", () => {
    const video = adjustAudioSdp(base, 128_000).split("\r\nm=")[3] ?? "";
    expect(video).not.toContain("stereo=1");
  });

  it("creates the fmtp line when it does not exist", () => {
    const withoutFmtp = base.replace(/a=fmtp:111 minptime=10;useinbandfec=1\r\n?/g, "");
    const sections = adjustAudioSdp(withoutFmtp, 128_000).split("\r\nm=");
    expect(sections[1]).toContain("a=fmtp:111 stereo=1");
    expect(fmtpOf(sections[1] ?? "")).toBe(fmtpOf(sections[2] ?? ""));
  });

  it("returns SDP intact when there is no audio with Opus", () => {
    const videoOnly = sdp(["v=0", "m=video 9 UDP/TLS/RTP/SAVPF 96", "a=rtpmap:96 VP8/90000"]);
    expect(adjustAudioSdp(videoOnly, 128_000)).toBe(videoOnly);
  });
});
