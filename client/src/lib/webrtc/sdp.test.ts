import { describe, expect, it } from "vitest";
import { ajustarSdpDoAudio } from "./sdp";

const sdp = (linhas: string[]) => linhas.join("\r\n");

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

const fmtpDe = (secao: string) =>
  secao.match(/a=fmtp:111 ([^\r\n]*)/)?.[1] ?? null;

describe("ajuste do SDP de áudio", () => {
  it("pede estéreo e a taxa escolhida", () => {
    const voice = ajustarSdpDoAudio(base, 256_000).split("\r\nm=")[1] ?? "";
    expect(voice).toContain("stereo=1");
    expect(voice).toContain("maxaveragebitrate=256000");
  });

  it("dá parâmetros idênticos às duas m-lines de áudio", () => {
    // They divide the payload 111 within the same BUNDLE; different parameters
    // are codec collision, and the browser delivers choppy audio in both
    // channels when this happens.
    const secoes = ajustarSdpDoAudio(base, 128_000).split("\r\nm=");
    expect(fmtpDe(secoes[1] ?? "")).toBe(fmtpDe(secoes[2] ?? ""));
    expect(fmtpDe(secoes[1] ?? "")).toContain("maxaveragebitrate=128000");
  });

  it("não mexe no vídeo", () => {
    const video = ajustarSdpDoAudio(base, 128_000).split("\r\nm=")[3] ?? "";
    expect(video).not.toContain("stereo=1");
  });

  it("cria a linha de fmtp quando ela não existe", () => {
    const semFmtp = base.replace(/a=fmtp:111 minptime=10;useinbandfec=1\r\n?/g, "");
    const secoes = ajustarSdpDoAudio(semFmtp, 128_000).split("\r\nm=");
    expect(secoes[1]).toContain("a=fmtp:111 stereo=1");
    expect(fmtpDe(secoes[1] ?? "")).toBe(fmtpDe(secoes[2] ?? ""));
  });

  it("devolve o SDP intacto quando não há áudio com Opus", () => {
    const soVideo = sdp(["v=0", "m=video 9 UDP/TLS/RTP/SAVPF 96", "a=rtpmap:96 VP8/90000"]);
    expect(ajustarSdpDoAudio(soVideo, 128_000)).toBe(soVideo);
  });
});
